import { randomBytes } from "node:crypto";

import { ObjectId } from "mongodb";
import type Stripe from "stripe";

import {
  fundings,
  paymentTransactions,
  type PaymentDonor,
  type PaymentProvider,
  type PaymentTransaction,
} from "../../db/collections.js";
import { AppError } from "../../lib/errors/app-error.js";
import type { AuthContext } from "../../types/auth.js";
import {
  getSslCommerzConfig,
  startSslCommerzCheckout,
  verifySslCommerzPayment,
} from "./providers/sslcommerz.provider.js";
import {
  constructStripeWebhookEvent,
  fetchStripeCheckoutSession,
  getStripeConfig,
  parseStripeCheckoutSession,
  startStripeCheckout,
  type StripePaymentDetails,
} from "./providers/stripe.provider.js";
import type { ProviderCheckoutSession } from "./providers/types.js";
import type { FundingCheckoutInput } from "./payments.validation.js";

export type CheckoutSessionResponse = {
  transactionId: string;
  amount: number;
  currency: "BDT";
  gateway: PaymentProvider;
  checkoutUrl: string;
};

// Unique, URL-safe transaction id sent to both gateways; kept short for
// SSLCommerz's 30-character tran_id limit.
function createTransactionId(): string {
  return `PA_${Date.now().toString(36)}_${randomBytes(4).toString("hex")}`;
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

// Creates the pending transaction, starts the selected provider's hosted
// checkout and returns its redirect URL. Never trusts client payment status.
export async function createFundingCheckout(
  auth: AuthContext | undefined,
  input: FundingCheckoutInput,
): Promise<CheckoutSessionResponse> {
  const gateway = input.gateway;

  // Fail fast before storing a transaction if the selected gateway lacks keys.
  if (gateway === "stripe") {
    getStripeConfig();
  } else {
    getSslCommerzConfig();
  }

  const { userId, donor } = resolveDonor(auth, input);
  const amountPoisha = input.amount * 100;
  const transactionId = createTransactionId();
  const now = new Date();

  await paymentTransactions().insertOne({
    _id: new ObjectId(),
    userId,
    donor,
    provider: gateway,
    providerTransactionId: transactionId,
    amountPoisha,
    currency: "BDT",
    status: "initiated",
    verifiedAt: null,
    providerReference: null,
    createdAt: now,
    updatedAt: now,
  });

  let session: ProviderCheckoutSession;
  try {
    const checkoutRequest = { transactionId, amountPoisha, donor };
    session =
      gateway === "stripe"
        ? await startStripeCheckout(checkoutRequest)
        : await startSslCommerzCheckout(checkoutRequest);
  } catch (error) {
    await paymentTransactions().updateOne(
      { provider: gateway, providerTransactionId: transactionId },
      { $set: { status: "failed", updatedAt: new Date() } },
    );
    throw error;
  }

  await paymentTransactions().updateOne(
    { provider: gateway, providerTransactionId: transactionId },
    {
      $set: {
        status: "pending",
        providerReference: session.providerReference,
        updatedAt: new Date(),
      },
    },
  );

  return {
    transactionId,
    amount: input.amount,
    currency: "BDT",
    gateway,
    checkoutUrl: session.checkoutUrl,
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

// Writes the verified funding ledger row once; repeated success/IPN/webhook
// calls are idempotent thanks to the unique paymentTransactionId index.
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

// Marks a pending transaction successful and writes its ledger row; the status
// filter and unique ledger index keep concurrent retries idempotent.
async function recordVerifiedPayment(
  transaction: PaymentTransaction,
  providerReference: string,
): Promise<void> {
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
        providerReference,
        updatedAt: verifiedAt,
      },
    },
  );
  await ensureFundingEntry({ ...transaction, status: "successful", verifiedAt });
}

// Verifies an SSLCommerz payment server-to-server, checks stored amount and
// currency, then records the successful status + funding entry idempotently.
async function verifyAndRecordSslCommerzPayment(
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

  const verification = await verifySslCommerzPayment(valId, {
    transactionId: transaction.providerTransactionId,
    amountPoisha: transaction.amountPoisha,
    currency: transaction.currency,
  });
  if (!verification) return false;

  await recordVerifiedPayment(transaction, verification.providerReference);
  return true;
}

// Callback-safe wrapper: verification failures simply report "not paid"
// instead of leaking gateway errors or marking a payment successful.
export async function handleSslCommerzSuccess(
  transactionId: string,
  valId: string,
): Promise<boolean> {
  try {
    return await verifyAndRecordSslCommerzPayment(transactionId, valId);
  } catch (error) {
    console.error("SSLCommerz verification failed", error);
    return false;
  }
}

// Marks an initiated/pending SSLCommerz transaction failed or canceled; never
// downgrades a transaction that has already been verified as successful.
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

// Verifies a Stripe Checkout Session against our stored transaction (metadata
// id, session binding, amount, currency) and records the paid ledger row once.
async function verifyAndRecordStripePayment(
  details: StripePaymentDetails,
): Promise<boolean> {
  if (!details.paid) return false;

  const transaction = await paymentTransactions().findOne({
    provider: "stripe",
    providerTransactionId: details.transactionId,
  });
  if (!transaction) return false;

  if (transaction.status === "successful" || transaction.status === "refunded") {
    await ensureFundingEntry(transaction);
    return true;
  }

  const sessionMatches =
    !transaction.providerReference ||
    transaction.providerReference === details.sessionId;
  const amountMatches = details.amountPoisha === transaction.amountPoisha;
  const currencyMatches = details.currency === transaction.currency;

  if (!sessionMatches || !amountMatches || !currencyMatches) {
    return false;
  }

  await recordVerifiedPayment(transaction, details.providerReference);
  return true;
}

// Success redirect handler: re-fetches the Stripe session server-side so a
// forged query string can never mark an unpaid transaction successful.
export async function handleStripeSuccess(
  sessionId: string,
): Promise<{ paid: boolean; transactionId: string }> {
  try {
    if (!sessionId) return { paid: false, transactionId: "" };

    const details = await fetchStripeCheckoutSession(sessionId);
    const paid = details ? await verifyAndRecordStripePayment(details) : false;

    let transactionId = details?.transactionId ?? "";
    if (!transactionId) {
      const fallback = await paymentTransactions().findOne(
        { provider: "stripe", providerReference: sessionId },
        { projection: { providerTransactionId: 1 } },
      );
      transactionId = fallback?.providerTransactionId ?? "";
    }

    return { paid, transactionId };
  } catch (error) {
    console.error("Stripe verification failed", error);
    return { paid: false, transactionId: "" };
  }
}

// Cancel redirect handler: marks the stored pending session canceled and
// returns our transaction id for the frontend status toast.
export async function cancelStripePayment(sessionId: string): Promise<string> {
  if (!sessionId) return "";
  try {
    const transaction = await paymentTransactions().findOne({
      provider: "stripe",
      providerReference: sessionId,
    });
    if (!transaction) return "";

    await paymentTransactions().updateOne(
      {
        _id: transaction._id,
        status: { $in: ["initiated", "pending"] },
      },
      { $set: { status: "canceled", updatedAt: new Date() } },
    );
    return transaction.providerTransactionId;
  } catch (error) {
    console.error("Stripe cancel callback error", error);
    return "";
  }
}

// Marks a pending Stripe transaction failed/canceled only; successful records
// are never downgraded by late expired/failed events.
async function markStripeSessionUnsuccessful(
  sessionId: string,
  outcome: "failed" | "canceled",
): Promise<void> {
  if (!sessionId) return;
  await paymentTransactions().updateOne(
    {
      provider: "stripe",
      providerReference: sessionId,
      status: { $in: ["initiated", "pending"] },
    },
    { $set: { status: outcome, updatedAt: new Date() } },
  );
}

// Processes verified Stripe webhook events idempotently. Checkout completion
// is re-verified from the signed session payload; async failures only mark
// pending transactions unsuccessful.
export async function handleStripeWebhookEvent(
  event: Stripe.Event,
): Promise<void> {
  if (
    event.type === "checkout.session.completed" ||
    event.type === "checkout.session.async_payment_succeeded"
  ) {
    const details = parseStripeCheckoutSession(
      event.data.object as Stripe.Checkout.Session,
    );
    if (details?.paid) {
      await verifyAndRecordStripePayment(details);
    }
    return;
  }

  if (
    event.type === "checkout.session.async_payment_failed" ||
    event.type === "checkout.session.expired"
  ) {
    const session = event.data.object as Stripe.Checkout.Session;
    const outcome =
      event.type === "checkout.session.expired" ? "canceled" : "failed";
    await markStripeSessionUnsuccessful(session.id, outcome);
  }
}

// Re-exported so the webhook controller can verify signatures through one
// service module while the provider file keeps Stripe SDK details isolated.
export { constructStripeWebhookEvent };
