import { ObjectId, type Filter } from "mongodb";

import {
  contactMessages,
  type ContactMessage,
  type ContactMessageStatus,
} from "../../db/collections.js";
import { AppError } from "../../lib/errors/app-error.js";
import type { ApiMeta } from "../../lib/http/response.js";
import type { AuthContext } from "../../types/auth.js";
import type {
  CreateContactMessageInput,
  ListContactMessagesQuery,
  ReviewContactMessageInput,
} from "./contact-messages.validation.js";

// Safe contact message shape for the volunteer review desk and submission receipt.
export type ContactMessageResponse = {
  id: string;
  name: string;
  email: string;
  message: string;
  status: ContactMessageStatus;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

// Shared 404 so missing, deleted and foreign records answer identically.
function contactMessageNotFound(): AppError {
  return new AppError(
    404,
    "CONTACT_MESSAGE_NOT_FOUND",
    "This contact message is no longer available.",
  );
}

// Maps a stored contact message to the API DTO.
function toContactMessageResponse(doc: ContactMessage): ContactMessageResponse {
  return {
    id: doc._id.toHexString(),
    name: doc.name,
    email: doc.email,
    message: doc.message,
    status: doc.status,
    reviewedAt: doc.reviewedAt ? doc.reviewedAt.toISOString() : null,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

// Creates a new public inquiry owned by the review desk.
export async function createContactMessage(
  input: CreateContactMessageInput,
): Promise<ContactMessageResponse> {
  const now = new Date();
  const doc: ContactMessage = {
    _id: new ObjectId(),
    name: input.name,
    email: input.email,
    message: input.message,
    status: "new",
    reviewedByUserId: null,
    reviewedAt: null,
    deletedAt: null,
    deletedByUserId: null,
    createdAt: now,
    updatedAt: now,
  };
  await contactMessages().insertOne(doc);
  return toContactMessageResponse(doc);
}

// What: lists non-deleted public inquiries for volunteers/admins.
// Why: the volunteer Public Messages panel must read the same durable queue.
// How: applies optional status filter, newest-first pagination, and safe DTOs.
export async function listContactMessages(
  _context: AuthContext,
  query: ListContactMessagesQuery,
): Promise<{ items: ContactMessageResponse[]; meta: ApiMeta }> {
  const filter: Filter<ContactMessage> = { deletedAt: null };
  if (query.status) filter.status = query.status;

  const [docs, total] = await Promise.all([
    contactMessages()
      .find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .toArray(),
    contactMessages().countDocuments(filter),
  ]);

  return {
    items: docs.map(toContactMessageResponse),
    meta: { page: query.page, limit: query.limit, total },
  };
}

// Marks a public inquiry reviewed; repeated calls stay idempotent.
export async function reviewContactMessage(
  context: AuthContext,
  contactMessageId: string,
  input: ReviewContactMessageInput,
): Promise<ContactMessageResponse> {
  const now = new Date();
  const existing = await contactMessages().findOne({
    _id: new ObjectId(contactMessageId),
    deletedAt: null,
  });
  if (!existing) throw contactMessageNotFound();

  if (existing.status === input.status) {
    return toContactMessageResponse(existing);
  }

  const updated = await contactMessages().findOneAndUpdate(
    { _id: existing._id, deletedAt: null },
    {
      $set: {
        status: input.status,
        reviewedByUserId: context.userId,
        reviewedAt: now,
        updatedAt: now,
      },
    },
    { returnDocument: "after" },
  );
  if (!updated) throw contactMessageNotFound();
  return toContactMessageResponse(updated);
}

// Soft-deletes a public inquiry so the queue and audit history stay recoverable.
export async function deleteContactMessage(
  context: AuthContext,
  contactMessageId: string,
): Promise<{ id: string; deleted: true }> {
  const now = new Date();
  const updated = await contactMessages().findOneAndUpdate(
    { _id: new ObjectId(contactMessageId), deletedAt: null },
    {
      $set: {
        deletedAt: now,
        deletedByUserId: context.userId,
        updatedAt: now,
      },
    },
    { returnDocument: "after" },
  );
  if (!updated) throw contactMessageNotFound();
  return { id: contactMessageId, deleted: true };
}
