import type { Filter } from "mongodb";

import {
  paymentTransactions,
  type PaymentProvider,
  type PaymentTransaction,
  type PaymentTransactionStatus,
} from "../../db/collections.js";
import type { ApiMeta } from "../../lib/http/response.js";
import type { AdminListPaymentsQuery } from "./admin.validation.js";

// Safe admin payment row: operational metadata only, never card data, secrets
// or raw gateway callback payloads.
export type AdminPaymentResponse = {
  id: string;
  userId: string;
  provider: PaymentProvider;
  providerTransactionId: string;
  amountPoisha: number;
  currency: "BDT";
  status: PaymentTransactionStatus;
  verifiedAt: string | null;
  providerReference: string | null;
  createdAt: string;
  updatedAt: string;
};

// Maps one stored transaction to the admin-safe DTO.
function toAdminPaymentResponse(doc: PaymentTransaction): AdminPaymentResponse {
  return {
    id: doc._id.toHexString(),
    userId: doc.userId,
    provider: doc.provider,
    providerTransactionId: doc.providerTransactionId,
    amountPoisha: doc.amountPoisha,
    currency: doc.currency,
    status: doc.status,
    verifiedAt: doc.verifiedAt ? doc.verifiedAt.toISOString() : null,
    providerReference: doc.providerReference,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

// Paginated payment operational list for admins with allow-listed filters.
export async function listAdminPayments(
  query: AdminListPaymentsQuery,
): Promise<{ items: AdminPaymentResponse[]; meta: ApiMeta }> {
  const filter: Filter<PaymentTransaction> = {};
  if (query.status) filter.status = query.status;
  if (query.provider) filter.provider = query.provider;

  const [docs, total] = await Promise.all([
    paymentTransactions()
      .find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .toArray(),
    paymentTransactions().countDocuments(filter),
  ]);

  return {
    items: docs.map(toAdminPaymentResponse),
    meta: { page: query.page, limit: query.limit, total },
  };
}
