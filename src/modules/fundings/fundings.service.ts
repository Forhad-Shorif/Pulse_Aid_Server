import type { Filter } from "mongodb";

import {
  fundings,
  type Funding,
  type PaymentProvider,
} from "../../db/collections.js";
import type { RecentFundingsQuery } from "./fundings.validation.js";

// Public ledger row: only display-safe donor fields are exposed; guest email,
// phone and gateway payloads never leave the backend.
export type PublicFundingResponse = {
  id: string;
  donorName: string;
  donorImage: string | null;
  amount: number;
  currency: "BDT";
  gateway: PaymentProvider;
  createdAt: string;
};

// Signed-in donor's own verified contribution history.
export type MyFundingResponse = {
  id: string;
  amount: number;
  currency: "BDT";
  status: Funding["status"];
  gateway: PaymentProvider;
  createdAt: string;
};

// Lists verified successful contributions newest first, optionally filtered by
// gateway; amount is converted from stored poisha to whole BDT.
export async function listRecentFundings(
  query: RecentFundingsQuery,
): Promise<PublicFundingResponse[]> {
  const filter: Filter<Funding> = { status: "successful" };
  if (query.gateway) filter.gateway = query.gateway;

  const docs = await fundings()
    .find(filter)
    .sort({ createdAt: -1, _id: -1 })
    .limit(query.limit)
    .toArray();

  return docs.map((doc) => ({
    id: doc._id.toHexString(),
    donorName: doc.donorName || "PulseAid supporter",
    donorImage: doc.donorImage ?? null,
    amount: Math.round(doc.amountPoisha) / 100,
    currency: doc.currency,
    gateway: doc.gateway ?? "sslcommerz",
    createdAt: doc.createdAt.toISOString(),
  }));
}

// Lists one signed-in user's funding history; scoped by userId so another
// donor's records can never be read.
export async function listMyFundings(userId: string): Promise<MyFundingResponse[]> {
  const docs = await fundings()
    .find({ userId })
    .sort({ createdAt: -1, _id: -1 })
    .limit(100)
    .toArray();

  return docs.map((doc) => ({
    id: doc._id.toHexString(),
    amount: Math.round(doc.amountPoisha) / 100,
    currency: doc.currency,
    status: doc.status,
    gateway: doc.gateway ?? "sslcommerz",
    createdAt: doc.createdAt.toISOString(),
  }));
}
