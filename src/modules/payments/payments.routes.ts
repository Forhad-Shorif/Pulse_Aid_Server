import { Router } from "express";

import { optionalAuthenticate } from "../../middleware/authenticate.js";
import { createRateLimiter } from "../../middleware/rate-limit.js";
import {
  createCheckoutController,
  sslcommerzCancelController,
  sslcommerzFailController,
  sslcommerzIpnController,
  sslcommerzSuccessController,
  stripeCancelController,
  stripeSuccessController,
  stripeWebhookController,
} from "./payments.controller.js";

export const paymentRoutes = Router();

// Checkout is public for guests but rate limited per IP; optional auth lets
// signed-in donors automatically use their stored profile details.
const checkoutLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  maxRequests: 30,
  message: "Too many payment attempts. Please wait a few minutes and try again.",
});

paymentRoutes.post(
  "/checkout",
  checkoutLimiter,
  optionalAuthenticate,
  createCheckoutController,
);

// SSLCommerz redirects the browser via GET or POST and sends IPN as a form
// POST; success/IPN always re-verify server-side before crediting the ledger.
paymentRoutes.all("/sslcommerz/success", sslcommerzSuccessController);
paymentRoutes.all("/sslcommerz/fail", sslcommerzFailController);
paymentRoutes.all("/sslcommerz/cancel", sslcommerzCancelController);
paymentRoutes.all("/sslcommerz/ipn", sslcommerzIpnController);

// Stripe redirects back via GET and notifies via signed POST webhook; success
// re-fetches the session server-side and the webhook verifies raw-body signing.
paymentRoutes.get("/stripe/success", stripeSuccessController);
paymentRoutes.get("/stripe/cancel", stripeCancelController);
paymentRoutes.post("/stripe/webhook", stripeWebhookController);
