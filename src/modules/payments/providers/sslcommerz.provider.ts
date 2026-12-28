import { env } from "../../../config/env.js";
import { AppError } from "../../../lib/errors/app-error.js";
import type {
  ProviderCheckoutRequest,
  ProviderCheckoutSession,
} from "./types.js";

// SSLCommerz endpoints mirror the official sslcommerz-nodejs README flow:
// init session -> hosted checkout redirect -> server-side validator API.
type SslCommerzConfig = {
  storeId: string;
  storePassword: string;
  isLive: boolean;
  baseUrl: string;
};

// Reads credentials lazily so missing payment env only affects checkout routes.
// Each provider is independent; PAYMENT_PROVIDER no longer disables one gateway.
export function getSslCommerzConfig(): SslCommerzConfig {
  const storeId = env.PAYMENT_STORE_ID?.trim();
  const storePassword = env.PAYMENT_STORE_PASSWORD?.trim();

  if (!storeId || !storePassword) {
    throw new AppError(
      503,
      "PAYMENT_NOT_CONFIGURED",
      "Online payment is not configured yet. Please try again later.",
    );
  }

  return {
    storeId,
    storePassword,
    isLive: env.PAYMENT_IS_LIVE === true,
    baseUrl: env.PAYMENT_IS_LIVE
      ? "https://securepay.sslcommerz.com"
      : "https://sandbox.sslcommerz.com",
  };
}

export type SslCommerzInitResponse = {
  GatewayPageURL: string;
  sessionkey: string | null;
};

// Creates a hosted checkout session via SSLCommerz's v4 init API using the
// same multipart form fields as the official Node library README example.
async function initSslCommerzPayment(
  payload: Record<string, string | number>,
): Promise<SslCommerzInitResponse> {
  const config = getSslCommerzConfig();
  const form = new FormData();
  form.append("store_id", config.storeId);
  form.append("store_passwd", config.storePassword);
  for (const [key, value] of Object.entries(payload)) {
    form.append(key, String(value));
  }

  let response: Response;
  try {
    response = await fetch(`${config.baseUrl}/gwprocess/v4/api.php`, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    throw new AppError(
      502,
      "GATEWAY_UNREACHABLE",
      "Could not reach the payment gateway. Please try again.",
    );
  }

  const data = (await response.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;

  if (
    !response.ok ||
    !data ||
    data.status !== "SUCCESS" ||
    typeof data.GatewayPageURL !== "string" ||
    !data.GatewayPageURL
  ) {
    throw new AppError(
      502,
      "GATEWAY_INIT_FAILED",
      "Could not start the payment. Please try again.",
    );
  }

  return {
    GatewayPageURL: data.GatewayPageURL,
    sessionkey: typeof data.sessionkey === "string" ? data.sessionkey : null,
  };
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

// Starts an SSLCommerz hosted checkout for a stored pending transaction.
export async function startSslCommerzCheckout(
  request: ProviderCheckoutRequest,
): Promise<ProviderCheckoutSession> {
  const callbacks = resolveCallbackUrls();
  const donor = request.donor;
  const session = await initSslCommerzPayment({
    total_amount: request.amountPoisha / 100,
    currency: "BDT",
    tran_id: request.transactionId,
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

  return {
    checkoutUrl: session.GatewayPageURL,
    providerReference: session.sessionkey,
  };
}

// Response fields needed from the v4 validator API; the raw payload is never
// stored so card/bank metadata stays out of our database.
type SslCommerzValidationResult = {
  status?: string;
  tran_id?: string;
  amount?: string | number;
  currency?: string;
  store_id?: string;
  bank_tran_id?: string;
  val_id?: string;
};

// Asks SSLCommerz directly whether a payment is valid; any network/parse error
// returns null so an unverified callback can never mark an order paid.
async function validateSslCommerzPayment(
  valId: string,
): Promise<SslCommerzValidationResult | null> {
  const config = getSslCommerzConfig();
  const params = new URLSearchParams({
    val_id: valId,
    store_id: config.storeId,
    store_passwd: config.storePassword,
    v: "1",
    format: "json",
  });

  try {
    const response = await fetch(
      `${config.baseUrl}/validator/api/validationserverAPI.php?${params.toString()}`,
      { method: "GET", signal: AbortSignal.timeout(20000) },
    );
    const data = (await response.json().catch(() => null)) as unknown;
    if (!response.ok || !data || typeof data !== "object") return null;
    return data as SslCommerzValidationResult;
  } catch {
    return null;
  }
}

// Server-to-server verification: checks that tran_id, amount, currency and
// store all match our stored transaction before returning a provider reference.
export async function verifySslCommerzPayment(
  valId: string,
  expected: {
    transactionId: string;
    amountPoisha: number;
    currency: string;
  },
): Promise<{ providerReference: string } | null> {
  const config = getSslCommerzConfig();
  const validation = await validateSslCommerzPayment(valId);
  if (!validation) return null;

  const validStatus =
    validation.status === "VALID" || validation.status === "VALIDATED";
  const transactionMatches = validation.tran_id === expected.transactionId;
  const amountMatches =
    Math.round(Number(validation.amount) * 100) === expected.amountPoisha;
  const currencyMatches = validation.currency === expected.currency;
  const storeMatches =
    !validation.store_id || validation.store_id === config.storeId;

  if (
    !validStatus ||
    !transactionMatches ||
    !amountMatches ||
    !currencyMatches ||
    !storeMatches
  ) {
    return null;
  }

  return { providerReference: validation.bank_tran_id || valId };
}
