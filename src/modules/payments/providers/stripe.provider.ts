import Stripe from "stripe";

import { env } from "../../../config/env.js";
import { AppError } from "../../../lib/errors/app-error.js";
import type {
  ProviderCheckoutRequest,
  ProviderCheckoutSession,
} from "./types.js";

export type StripeConfig = {
  secretKey: string;
};

// Reads Stripe credentials lazily so a missing key only disables Stripe
// checkout instead of breaking app startup or SSLCommerz.
export function getStripeConfig(): StripeConfig {
  const secretKey = env.STRIPE_SECRET_KEY?.trim();
  if (!secretKey) {
    throw new AppError(
      503,
      "PAYMENT_NOT_CONFIGURED",
      "Online payment is not configured yet. Please try again later.",
    );
  }
  return { secretKey };
}

// Webhook verification needs its own signing secret from the Stripe dashboard.
function getStripeWebhookSecret(): string {
  const webhookSecret = env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!webhookSecret) {
    throw new AppError(
      503,
      "PAYMENT_NOT_CONFIGURED",
      "Online payment is not configured yet. Please try again later.",
    );
  }
  return webhookSecret;
}

// Creates a thin Stripe SDK client; the secret key never reaches the browser.
function createStripeClient(): Stripe {
  return new Stripe(getStripeConfig().secretKey);
}

// Starts a hosted Stripe Checkout Session (card payments) for one transaction.
// Returns Stripe's hosted URL and the session id stored as our reference.
export async function startStripeCheckout(
  request: ProviderCheckoutRequest,
): Promise<ProviderCheckoutSession> {
  const stripe = createStripeClient();
  const base = env.BETTER_AUTH_URL.replace(/\/+$/, "");
  const successUrl = `${base}/api/v1/payments/stripe/success?session_id={CHECKOUT_SESSION_ID}`;
  const cancelUrl = `${base}/api/v1/payments/stripe/cancel?session_id={CHECKOUT_SESSION_ID}`;

  let session: Stripe.Checkout.Session;
  try {
    session = await stripe.checkout.sessions.create({
      mode: "payment",
      allowed_payment_method_types: ["card"],
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "bdt",
            unit_amount: request.amountPoisha,
            product_data: {
              name: "PulseAid Funding Contribution",
            },
          },
        },
      ],
      customer_email: request.donor.email,
      client_reference_id: request.transactionId,
      metadata: { transactionId: request.transactionId },
      payment_intent_data: {
        metadata: { transactionId: request.transactionId },
      },
      success_url: successUrl,
      cancel_url: cancelUrl,
    });
  } catch (error) {
    console.error(
      "Stripe checkout session creation failed",
      error instanceof Error ? error.message : error,
    );
    throw new AppError(
      502,
      "GATEWAY_INIT_FAILED",
      "Could not start the payment. Please try again.",
    );
  }

  if (!session.url || !session.id) {
    throw new AppError(
      502,
      "GATEWAY_INIT_FAILED",
      "Could not start the payment. Please try again.",
    );
  }

  return {
    checkoutUrl: session.url,
    providerReference: session.id,
  };
}

// Fields from a Checkout Session that we need for server-side verification.
export type StripePaymentDetails = {
  transactionId: string;
  sessionId: string;
  amountPoisha: number;
  currency: string;
  paid: boolean;
  providerReference: string;
};

// Extracts only verification-relevant fields from a Checkout Session and never
// exposes card/payment-method details.
export function parseStripeCheckoutSession(
  session: Stripe.Checkout.Session,
): StripePaymentDetails | null {
  const transactionId =
    typeof session.metadata?.transactionId === "string"
      ? session.metadata.transactionId.trim()
      : "";
  const amountPoisha = session.amount_total;
  const currency = session.currency?.toUpperCase() ?? "";

  if (!transactionId || typeof amountPoisha !== "number" || !currency) {
    return null;
  }

  const paymentIntentId =
    typeof session.payment_intent === "string"
      ? session.payment_intent
      : (session.payment_intent?.id ?? null);

  return {
    transactionId,
    sessionId: session.id,
    amountPoisha,
    currency,
    paid: session.mode === "payment" && session.payment_status === "paid",
    providerReference: paymentIntentId ?? session.id,
  };
}

// Retrieves the Checkout Session directly from Stripe for success-callback
// verification; network/parse failures return null and never mark it paid.
export async function fetchStripeCheckoutSession(
  sessionId: string,
): Promise<StripePaymentDetails | null> {
  if (!sessionId) return null;
  try {
    const session = await createStripeClient().checkout.sessions.retrieve(
      sessionId,
    );
    return parseStripeCheckoutSession(session);
  } catch {
    return null;
  }
}

// Verifies Stripe's signature against the raw webhook body; invalid signatures
// become a 400 and missing webhook config becomes 503.
export function constructStripeWebhookEvent(
  rawBody: Buffer,
  signature: string,
): Stripe.Event {
  const webhookSecret = getStripeWebhookSecret();
  try {
    return createStripeClient().webhooks.constructEvent(
      rawBody,
      signature,
      webhookSecret,
    );
  } catch {
    throw new AppError(
      400,
      "INVALID_WEBHOOK_SIGNATURE",
      "Invalid Stripe webhook signature.",
    );
  }
}
