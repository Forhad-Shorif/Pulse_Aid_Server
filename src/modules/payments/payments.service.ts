import { randomBytes } from "node:crypto";

import { ObjectId } from "mongodb";

import { env } from "../../config/env.js";
import {
  fundings,
  paymentTransactions,
  type PaymentDonor,
  type PaymentTransaction,
} from "../../db/collections.js";
import { AppError } from "../../lib/errors/app-error.js";
import type { AuthContext } from "../../types/auth.js";
import {
  getSslCommerzConfig,
  initSslCommerzPayment,
  validateSslCommerzPayment,
} from "./sslcommerz.client.js";
import type { FundingCheckoutInput } from "./payments.validation.js";

export type CheckoutSessionResponse = {
  transactionId: string;
  amount: number;
  currency: "BDT";
  gateway: "sslcommerz";
  checkoutUrl: string;
};

// Unique, URL-safe transaction id sent to SSLCommerz (kept under 30 chars).
function createTransactionId(): string {
  return `PA_${Date.now().toString(36)}_${randomBytes(4).toString("hex")}`;
}

// Builds the backend callback URLs; env values override the local defaults so
// production can point at its public backend domain.
function resolveCallbackUrls() {
  const base = env.BETTER_AUTH_URL.replace(/\/+$/, "");
  const local = (step: string) =>
    `${base}/api/v1/payments/sslcommerz/${step}`;

  return {
    successUrl: env.PAYMENT_SUCCESS_URL || local("success"),
    failUrl: env.PAYMENT_FAIL_URL || local("fail"),
    cancelUrl: env.PAYMENT_CANCEL_URL || local("cancel"),
    ipnUrl: env.PAYMENT_IPN_URL || local("ipn"),
  };
}

// Signed-in users use their account profile; guests must submit name + email
// and may optionally add phone and an uploaded photo URL.
function resolveDonor(
  auth: AuthContext | undefined,
  input: FundingCheckoutInput,
): { userId: string | null; donor: PaymentDonor } {
  if (auth) {
    if (auth.status === "blocked") {
      throw new AppError(
        403,
        "ACCOUNT_BLOCKED",
        "Your account is blocked. Please contact support.",
      );
    }
    return {
      userId: auth.userId,
      donor: {
        name: auth.name?.trim() || "PulseAid supporter",
        email: auth.email,
        phone: auth.phone || null,
        image: auth.image || null,
      },
    };
  }

  const guest = input.guest;
  if (!guest) {
    throw new AppError(
      400,
      "GUEST_DETAILS_REQUIRED",
      "Please enter your name and email to continue.",
    );
  }

  return {
    userId: null,
    donor: {
      name: guest.name,
      email: guest.email,
      phone: guest.phone ?? null,
      image: guest.image ?? null,
    },
  };
}

// Creates the pending transaction, starts SSLCommerz hosted checkout and
// returns the gateway URL. Never trusts client-side payment status.
export async function createFundingCheckout(
  auth: AuthContext | undefined,
  input: FundingCheckoutInput,
): Promise<CheckoutSessionResponse> {
  getSslCommerzConfig();

  const { userId, donor } = resolveDonor(auth, input);
  const amountPoisha = input.amount * 100;
  const transactionId = createTransactionId();
  const now = new Date();
  const callbacks = resolveCallbackUrls();

  await paymentTransactions().insertOne({
    _id: new ObjectId(),
    userId,
    donor,
    provider: "sslcommerz",
    providerTransactionId: transactionId,
    amountPoisha,
    currency: "BDT",
    status: "initiated",
    verifiedAt: null,
    providerReference: null,
    createdAt: now,
    updatedAt: now,
  });

  let session: Awaited<ReturnType<typeof initSslCommerzPayment>>;
  try {
    session = await initSslCommerzPayment({
      total_amount: input.amount,
      currency: "BDT",
      tran_id: transactionId,
      success_url: callbacks.successUrl,
      fail_url: callbacks.failUrl,
      cancel_url: callbacks.cancelUrl,
      ipn_url: callbacks.ipnUrl,
      cus_name: donor.name,
      cus_email: donor.email,
      // SSLCommerz requires a non-empty phone; guests may leave theirs blank.
      cus_phone: donor.phone || "01700000000",
      cus_add1: "Dhaka",
      cus_add2: "Dhaka",
      cus_city: "Dhaka",
      cus_state: "Dhaka",
      cus_postcode: "1000",
      cus_country: "Bangladesh",
      shipping_method: "NO",
      product_name: "PulseAid Funding Contribution",
      product_category: "Donation",
      product_profile: "general",
    });
  } catch (error) {
    await paymentTransactions().updateOne(
      { provider: "sslcommerz", providerTransactionId: transactionId },
      { $set: { status: "failed", updatedAt: new Date() } },
    );
    throw error;
  }

  await paymentTransactions().updateOne(
    { provider: "sslcommerz", providerTransactionId: transactionId },
    {
      $set: {
        status: "pending",
        providerReference: session.sessionkey,
        updatedAt: new Date(),
      },
    },
  );

  return {
    transactionId,
    amount: input.amount,
    currency: "BDT",
    gateway: "sslcommerz",
    checkoutUrl: session.GatewayPageURL,
  };
}

// Mongo duplicate-key errors are expected during concurrent callback retries
// because the funding ledger enforces one row per payment transaction.
function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === 11000
  );
}

// Writes the verified funding ledger row once; repeated success/IPN calls are
// idempotent thanks to the unique paymentTransactionId index.
async function ensureFundingEntry(transaction: PaymentTransaction): Promise<void> {
  try {
    await fundings().updateOne(
      { paymentTransactionId: transaction._id },
      {
        $setOnInsert: {
          userId: transaction.userId,
          paymentTransactionId: transaction._id,
          gateway: transaction.provider,
          donorName: transaction.donor?.name || "PulseAid supporter",
          donorImage: transaction.donor?.image ?? null,
          amountPoisha: transaction.amountPoisha,
          currency: transaction.currency,
          status: "successful",
          createdAt: transaction.verifiedAt ?? new Date(),
        },
      },
      { upsert: true },
    );
  } catch (error) {
    if (!isDuplicateKeyError(error)) throw error;
  }
}

// Verifies a payment server-to-server with SSLCommerz, checks that tran_id,
// amount, currency and store all match our stored transaction, then records
// the successful status + funding entry idempotently.
async function verifyAndRecordPayment(
  transactionId: string,
  valId: string,
): Promise<boolean> {
  if (!transactionId || !valId) return false;

  const transaction = await paymentTransactions().findOne({
    provider: "sslcommerz",
    providerTransactionId: transactionId,
  });
  if (!transaction) return false;

  if (transaction.status === "successful" || transaction.status === "refunded") {
    await ensureFundingEntry(transaction);
    return true;
  }

  const config = getSslCommerzConfig();
  const validation = await validateSslCommerzPayment(valId);
  if (!validation) return false;

  const validStatus =
    validation.status === "VALID" || validation.status === "VALIDATED";
  const transactionMatches = validation.tran_id === transaction.providerTransactionId;
  const amountMatches =
    Math.round(Number(validation.amount) * 100) === transaction.amountPoisha;
  const currencyMatches = validation.currency === transaction.currency;
  const storeMatches =
    !validation.store_id || validation.store_id === config.storeId;

  if (
    !validStatus ||
    !transactionMatches ||
    !amountMatches ||
    !currencyMatches ||
    !storeMatches
  ) {
    return false;
  }

  const verifiedAt = new Date();
  await paymentTransactions().updateOne(
    {
      _id: transaction._id,
      status: { $nin: ["successful", "refunded"] },
    },
    {
      $set: {
        status: "successful",
        verifiedAt,
        providerReference: validation.bank_tran_id || valId,
        updatedAt: verifiedAt,
      },
    },
  );

  await ensureFundingEntry({ ...transaction, status: "successful", verifiedAt });
  return true;
}

// Callback-safe wrapper: verification failures simply report "not paid"
// instead of leaking gateway errors or marking a payment successful.
export async function handleSslCommerzSuccess(
  transactionId: string,
  valId: string,
): Promise<boolean> {
  try {
    return await verifyAndRecordPayment(transactionId, valId);
  } catch (error) {
    console.error("SSLCommerz verification failed", error);
    return false;
  }
}

// Marks an initiated/pending transaction failed or canceled; never downgrades
// a transaction that has already been verified as successful.
export async function markPaymentUnsuccessful(
  transactionId: string,
  outcome: "failed" | "canceled",
): Promise<void> {
  if (!transactionId) return;
  await paymentTransactions().updateOne(
    {
      provider: "sslcommerz",
      providerTransactionId: transactionId,
      status: { $in: ["initiated", "pending"] },
    },
    { $set: { status: outcome, updatedAt: new Date() } },
  );
}
