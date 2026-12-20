import { ObjectId, type Filter, type Sort } from "mongodb";

import { getDb } from "../../db/client.js";
import {
  donationRequests,
  donations,
  type Donation,
  type DonationRequest,
  type DonationStatus,
} from "../../db/collections.js";
import { AppError } from "../../lib/errors/app-error.js";
import type { ApiMeta } from "../../lib/http/response.js";
import type { AuthContext } from "../../types/auth.js";
import {
  toDhakaDateString,
  toRequestResponse,
  type RequestResponse,
} from "../requests/request.service.js";
import type { ListDonationsQuery } from "./donation.validation.js";

// Dashboard shape for one accepted donation commitment, flattened with the
// request details the My Donations page shows.
export type DonationResponse = {
  id: string;
  requestId: string;
  recipientName: string;
  hospitalName: string;
  address: string;
  requesterName: string;
  donationDate: string;
  donationTime: string;
  bloodGroup: string;
  status: string;
  acceptedAt: string;
  createdAt: string;
};

// Stored `inprogress` becomes `in_progress` for the dashboard tabs.
function toDonationApiStatus(status: DonationStatus): string {
  return status === "inprogress" ? "in_progress" : status;
}

// Builds the list item from the donation plus its request snapshot. A request
// that is later removed still leaves the commitment history readable.
function toDonationResponse(
  donation: Donation,
  request: DonationRequest | null,
): DonationResponse {
  return {
    id: donation._id.toHexString(),
    requestId: donation.requestId.toHexString(),
    recipientName: request?.recipient.name ?? "",
    hospitalName: request?.hospital.name ?? "",
    address: request?.hospital.address ?? "",
    requesterName: request?.requesterNameSnapshot ?? "",
    donationDate: request ? toDhakaDateString(request.donationDate) : "",
    donationTime: request?.donationTime ?? "",
    bloodGroup: request?.recipient.bloodGroup ?? "",
    status: toDonationApiStatus(donation.status),
    acceptedAt: donation.acceptedAt.toISOString(),
    createdAt: donation.createdAt.toISOString(),
  };
}

// Accepts a pending request for the active donor and records the commitment.
// Transaction keeps request and donation consistent: exactly one donor can win
// the conditional pending -> inprogress update, and the donation insert only
// commits together with it.
export async function acceptRequest(
  context: AuthContext,
  requestId: string,
): Promise<RequestResponse> {
  const requestObjectId = new ObjectId(requestId);
  const session = getDb().client.startSession();

  try {
    const accepted = await session.withTransaction(
      async (): Promise<DonationRequest> => {
        const request = await donationRequests().findOne(
          { _id: requestObjectId, deletedAt: null },
          { session },
        );
        if (!request) {
          throw new AppError(
            404,
            "REQUEST_NOT_FOUND",
            "This donation request is no longer available.",
          );
        }
        if (request.requesterUserId === context.userId) {
          throw new AppError(
            403,
            "OWN_REQUEST",
            "You cannot accept your own blood request.",
          );
        }
        if (request.status !== "pending" || request.acceptedDonorUserId) {
          throw new AppError(
            409,
            "REQUEST_ALREADY_ACCEPTED",
            "This request has already been accepted or is no longer pending.",
          );
        }

        const previous = await donations().findOne(
          { requestId: requestObjectId, donorUserId: context.userId },
          { session },
        );
        if (previous) {
          throw new AppError(
            409,
            "DONATION_ALREADY_EXISTS",
            "You have already accepted this request before.",
          );
        }

        const now = new Date();
        const updated = await donationRequests().findOneAndUpdate(
          {
            _id: requestObjectId,
            status: "pending",
            acceptedDonorUserId: null,
            deletedAt: null,
          },
          {
            $set: {
              status: "inprogress",
              acceptedDonorUserId: context.userId,
              updatedAt: now,
            },
          },
          { returnDocument: "after", session },
        );
        if (!updated) {
          throw new AppError(
            409,
            "REQUEST_ALREADY_ACCEPTED",
            "This request has already been accepted or is no longer pending.",
          );
        }

        const donation: Donation = {
          _id: new ObjectId(),
          requestId: requestObjectId,
          donorUserId: context.userId,
          requestOwnerUserId: request.requesterUserId,
          status: "inprogress",
          acceptedAt: now,
          completedAt: null,
          canceledAt: null,
          createdAt: now,
          updatedAt: now,
        };
        await donations().insertOne(donation, { session });

        return updated;
      },
    );

    return toRequestResponse(accepted, context);
  } finally {
    await session.endSession();
  }
}

// Lists the signed-in donor's own commitments, newest first, with an optional
// status filter and server pagination.
export async function listMyDonations(
  context: AuthContext,
  query: ListDonationsQuery,
): Promise<{ items: DonationResponse[]; meta: ApiMeta }> {
  const filter: Filter<Donation> = { donorUserId: context.userId };
  if (query.status) filter.status = query.status;

  const sort = { createdAt: -1, _id: -1 } as Sort;
  const [docs, total] = await Promise.all([
    donations()
      .find(filter)
      .sort(sort)
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .toArray(),
    donations().countDocuments(filter),
  ]);

  const requestDocs = docs.length
    ? await donationRequests()
        .find({ _id: { $in: docs.map((doc) => doc.requestId) } })
        .toArray()
    : [];
  const requestsById = new Map(
    requestDocs.map((request) => [request._id.toHexString(), request]),
  );

  const items = docs.map((donation) =>
    toDonationResponse(
      donation,
      requestsById.get(donation.requestId.toHexString()) ?? null,
    ),
  );

  return {
    items,
    meta: { page: query.page, limit: query.limit, total },
  };
}

// Releases the owner's in-progress commitment. The donation is marked canceled
// and the request returns to pending in one transaction so another donor can
// accept it again.
export async function cancelDonation(
  context: AuthContext,
  donationId: string,
): Promise<{ id: string; status: "canceled" }> {
  const donationObjectId = new ObjectId(donationId);
  const session = getDb().client.startSession();

  try {
    await session.withTransaction(async () => {
      const donation = await donations().findOne(
        { _id: donationObjectId },
        { session },
      );
      if (!donation || donation.donorUserId !== context.userId) {
        throw new AppError(
          404,
          "DONATION_NOT_FOUND",
          "This donation commitment is no longer available.",
        );
      }
      if (donation.status !== "inprogress") {
        throw new AppError(
          409,
          "DONATION_STATUS_CHANGED",
          "Only an in-progress commitment can be canceled.",
        );
      }

      const now = new Date();
      const canceled = await donations().findOneAndUpdate(
        {
          _id: donationObjectId,
          donorUserId: context.userId,
          status: "inprogress",
        },
        { $set: { status: "canceled", canceledAt: now, updatedAt: now } },
        { returnDocument: "after", session },
      );
      if (!canceled) {
        throw new AppError(
          409,
          "DONATION_STATUS_CHANGED",
          "This commitment changed. Reload and try again.",
        );
      }

      const released = await donationRequests().findOneAndUpdate(
        {
          _id: donation.requestId,
          status: "inprogress",
          acceptedDonorUserId: context.userId,
          deletedAt: null,
        },
        {
          $set: {
            status: "pending",
            acceptedDonorUserId: null,
            updatedAt: now,
          },
        },
        { returnDocument: "after", session },
      );
      if (!released) {
        throw new AppError(
          409,
          "REQUEST_STATUS_CHANGED",
          "This request changed and can no longer be released. Reload and try again.",
        );
      }
    });
  } finally {
    await session.endSession();
  }

  return { id: donationObjectId.toHexString(), status: "canceled" };
}
