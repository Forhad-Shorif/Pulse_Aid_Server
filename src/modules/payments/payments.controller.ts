import type { Request, Response } from "express";

import { env } from "../../config/env.js";
import { AppError } from "../../lib/errors/app-error.js";
import { sendSuccess } from "../../lib/http/response.js";
import {
  cancelStripePayment,
  constructStripeWebhookEvent,
  createFundingCheckout,
  handleSslCommerzSuccess,
  handleStripeSuccess,
  handleStripeWebhookEvent,
  markPaymentUnsuccessful,
} from "./payments.service.js";
import { fundingCheckoutSchema } from "./payments.validation.js";

// POST /api/v1/payments/checkout — starts a guest or signed-in hosted checkout
// with the selected gateway (SSLCommerz or Stripe) and returns its page URL.
export async function createCheckoutController(
  req: Request,
  res: Response,
): Promise<void> {
  const input = fundingCheckoutSchema.parse(req.body);
  const session = await createFundingCheckout(req.auth, input);
  sendSuccess(res, session, {
    status: 201,
    message: "Checkout session created",
  });
}

// Reads one callback field from form POST body or query string; values are
// always treated as plain strings, never trusted for payment status.
function readCallbackValue(req: Request, key: string): string {
  const body = req.body as Record<string, unknown> | undefined;
  const query = req.query as Record<string, unknown> | undefined;
  const value = body?.[key] ?? query?.[key];
  return typeof value === "string" ? value.trim() : "";
}

// Sends the donor's browser back to the funding page with a status flag the
// frontend only uses for display/toasts; the ledger itself is already updated.
function redirectToFunding(
  res: Response,
  status: "success" | "failed" | "canceled",
  transactionId: string,
): void {
  const base = env.NEXT_PUBLIC_APP_BASE_URL.replace(/\/+$/, "");
  const params = new URLSearchParams({ payment: status });
  if (transactionId) params.set("tran_id", transactionId);
  res.redirect(302, `${base}/funding?${params.toString()}`);
}

// GET/POST /payments/sslcommerz/success — verifies val_id server-to-server
// before redirecting the browser to the funding page.
export async function sslcommerzSuccessController(
  req: Request,
  res: Response,
): Promise<void> {
  const transactionId = readCallbackValue(req, "tran_id");
  const valId = readCallbackValue(req, "val_id");
  const paid = await handleSslCommerzSuccess(transactionId, valId);
  redirectToFunding(res, paid ? "success" : "failed", transactionId);
}

// GET/POST /payments/sslcommerz/fail — marks pending transaction failed only.
export async function sslcommerzFailController(
  req: Request,
  res: Response,
): Promise<void> {
  const transactionId = readCallbackValue(req, "tran_id");
  try {
    await markPaymentUnsuccessful(transactionId, "failed");
  } catch (error) {
    console.error("SSLCommerz fail callback error", error);
  }
  redirectToFunding(res, "failed", transactionId);
}

// GET/POST /payments/sslcommerz/cancel — marks pending transaction canceled.
export async function sslcommerzCancelController(
  req: Request,
  res: Response,
): Promise<void> {
  const transactionId = readCallbackValue(req, "tran_id");
  try {
    await markPaymentUnsuccessful(transactionId, "canceled");
  } catch (error) {
    console.error("SSLCommerz cancel callback error", error);
  }
  redirectToFunding(res, "canceled", transactionId);
}

// POST /payments/sslcommerz/ipn — server-to-server notification; always
// answers plain "OK" so the gateway does not retry forever, while verification
// and ledger writes stay idempotent.
export async function sslcommerzIpnController(
  req: Request,
  res: Response,
): Promise<void> {
  const transactionId = readCallbackValue(req, "tran_id");
  const valId = readCallbackValue(req, "val_id");
  const status = readCallbackValue(req, "status").toUpperCase();

  if (status === "FAILED") {
    try {
      await markPaymentUnsuccessful(transactionId, "failed");
    } catch (error) {
      console.error("SSLCommerz IPN fail update error", error);
    }
  } else if (status === "CANCELLED" || status === "CANCELED") {
    try {
      await markPaymentUnsuccessful(transactionId, "canceled");
    } catch (error) {
      console.error("SSLCommerz IPN cancel update error", error);
    }
  } else if (valId) {
    await handleSslCommerzSuccess(transactionId, valId);
  }

  res.status(200).type("text/plain").send("OK");
}

// GET /payments/stripe/success — retrieves the Checkout Session from Stripe,
// verifies it server-side, then redirects the browser to the funding page.
export async function stripeSuccessController(
  req: Request,
  res: Response,
): Promise<void> {
  const sessionId = readCallbackValue(req, "session_id");
  const result = await handleStripeSuccess(sessionId);
  redirectToFunding(res, result.paid ? "success" : "failed", result.transactionId);
}

// GET /payments/stripe/cancel — marks the pending transaction canceled only.
export async function stripeCancelController(
  req: Request,
  res: Response,
): Promise<void> {
  const sessionId = readCallbackValue(req, "session_id");
  const transactionId = await cancelStripePayment(sessionId);
  redirectToFunding(res, "canceled", transactionId);
}

// POST /payments/stripe/webhook — verifies the Stripe signature over the raw
// body (mounted before express.json in app.ts), then updates the ledger
// idempotently. Non-2xx responses let Stripe retry failed processing.
export async function stripeWebhookController(
  req: Request,
  res: Response,
): Promise<void> {
  const signature = req.headers["stripe-signature"];
  const rawBody = req.body as unknown;

  if (
    !Buffer.isBuffer(rawBody) ||
    typeof signature !== "string" ||
    !signature
  ) {
    throw new AppError(
      400,
      "INVALID_WEBHOOK_SIGNATURE",
      "Invalid Stripe webhook signature.",
    );
  }

  const event = constructStripeWebhookEvent(rawBody, signature);
  await handleStripeWebhookEvent(event);
  res.status(200).json({ received: true });
}
