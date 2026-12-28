import type { PaymentDonor } from "../../../db/collections.js";

// Shared checkout details passed to each payment provider implementation.
export type ProviderCheckoutRequest = {
  transactionId: string;
  amountPoisha: number;
  donor: PaymentDonor;
};

// Hosted checkout URL plus the provider reference stored on our transaction.
export type ProviderCheckoutSession = {
  checkoutUrl: string;
  providerReference: string | null;
};
