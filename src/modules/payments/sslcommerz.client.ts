import { env } from "../../config/env.js";
import { AppError } from "../../lib/errors/app-error.js";

// SSLCommerz endpoints mirror the official sslcommerz-nodejs README flow:
// init session -> hosted checkout redirect -> server-side validator API.
type SslCommerzConfig = {
  storeId: string;
  storePassword: string;
  isLive: boolean;
  baseUrl: string;
};

// Reads credentials lazily so missing payment env only affects checkout routes.
export function getSslCommerzConfig(): SslCommerzConfig {
  const storeId = env.PAYMENT_STORE_ID?.trim();
  const storePassword = env.PAYMENT_STORE_PASSWORD?.trim();

  if (env.PAYMENT_PROVIDER !== "sslcommerz" || !storeId || !storePassword) {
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
export async function initSslCommerzPayment(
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

// Response fields needed from the v4 validator API; the raw payload is never
// stored so card/bank metadata stays out of our database.
export type SslCommerzValidationResult = {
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
export async function validateSslCommerzPayment(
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
