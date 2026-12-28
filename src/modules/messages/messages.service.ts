import { ObjectId, type Filter } from "mongodb";

import { getDb } from "../../db/client.js";
import {
  messageThreads,
  messages,
  type Message,
  type MessageThread,
  type ThreadCategory,
  type ThreadStatus,
} from "../../db/collections.js";
import { findPage } from "../../lib/db/pagination.js";
import { AppError } from "../../lib/errors/app-error.js";
import type { ApiMeta } from "../../lib/http/response.js";
import {
  loadActiveUserIdsByRole,
  loadUserIdentities,
  type UserIdentity,
} from "../../lib/users.js";
import type { AuthContext } from "../../types/auth.js";
import type {
  CreateAdminVolunteerThreadInput,
  CreateThreadInput,
  ListThreadsQuery,
  SendMessageInput,
} from "./messages.validation.js";

// API shape for one message inside a thread.
export type MessageResponse = {
  id: string;
  senderUserId: string;
  senderName: string;
  senderRole: string;
  body: string;
  createdAt: string;
  readBy: { userId: string; readAt: string }[];
  canDelete: boolean;
};

// API shape for one conversation thread with its message history.
export type ThreadResponse = {
  id: string;
  subject: string;
  category: ThreadCategory;
  counterpartRole: string;
  counterpartUserId: string;
  counterpartName: string;
  counterpartDistrict: string;
  status: ThreadStatus;
  lastMessageAt: string;
  createdAt: string;
  updatedAt: string;
  messages: MessageResponse[];
};

// Shared 404 so missing and foreign threads answer identically.
function threadNotFound(): AppError {
  return new AppError(
    404,
    "THREAD_NOT_FOUND",
    "This conversation is no longer available.",
  );
}

// Finds a non-deleted thread the caller participates in; missing and foreign
// threads both map to the shared 404.
async function findParticipantThread(
  context: AuthContext,
  threadId: string,
): Promise<MessageThread> {
  const thread = await messageThreads().findOne({
    _id: new ObjectId(threadId),
    participantIds: context.userId,
    deletedAt: null,
  });
  if (!thread) throw threadNotFound();
  return thread;
}

// Finds active user ids for a routing policy. Donor messages reach every
// active volunteer; volunteer escalations reach every active admin.
async function loadRecipientIds(policy: "volunteer_desk" | "admin") {
  const role = policy === "admin" ? "admin" : "volunteers";
  return loadActiveUserIdsByRole(role);
}

// Maps one message to the safe DTO and marks own messages deletable.
function toMessageResponse(
  doc: Message,
  identities: Map<string, UserIdentity>,
  currentUserId: string,
): MessageResponse {
  const identity = identities.get(doc.senderUserId);
  return {
    id: doc._id.toHexString(),
    senderUserId: doc.senderUserId,
    senderName: identity?.name || "Participant",
    senderRole: identity?.role || "donors",
    body: doc.body,
    createdAt: doc.createdAt.toISOString(),
    readBy: doc.readBy.map((entry) => ({
      userId: entry.userId,
      readAt: entry.readAt.toISOString(),
    })),
    canDelete: doc.senderUserId === currentUserId,
  };
}

// Resolves the other participant on a thread from real participant ids, so the
// inbox can show the counterpart's name, role, and district without trusting
// any client-supplied identity.
function resolveCounterpart(
  participantIds: string[],
  identities: Map<string, UserIdentity>,
  currentUserId: string,
  currentUserRole: string,
): {
  userId: string;
  role: string;
  name: string;
  district: string;
} {
  let fallback: { userId: string; identity: UserIdentity } | null = null;
  for (const id of participantIds) {
    if (id === currentUserId) continue;
    const identity = identities.get(id);
    if (!identity) continue;
    if (identity.role !== currentUserRole) {
      return {
        userId: id,
        role: identity.role,
        name: identity.name,
        district: identity.district,
      };
    }
    if (!fallback) fallback = { userId: id, identity };
  }
  return {
    userId: fallback?.userId ?? "",
    role: fallback?.identity.role ?? "",
    name: fallback?.identity.name ?? "",
    district: fallback?.identity.district ?? "",
  };
}

// Builds thread DTOs from threads plus their already-loaded messages.
function toThreadResponse(
  thread: MessageThread,
  threadMessages: Message[],
  identities: Map<string, UserIdentity>,
  currentUserId: string,
  currentUserRole: string,
): ThreadResponse {
  const counterpart = resolveCounterpart(
    thread.participantIds,
    identities,
    currentUserId,
    currentUserRole,
  );
  return {
    id: thread._id.toHexString(),
    subject: thread.subject,
    category: thread.category,
    counterpartRole: counterpart.role,
    counterpartUserId: counterpart.userId,
    counterpartName: counterpart.name,
    counterpartDistrict: counterpart.district,
    status: thread.status,
    lastMessageAt: thread.lastMessageAt.toISOString(),
    createdAt: thread.createdAt.toISOString(),
    updatedAt: thread.updatedAt.toISOString(),
    messages: threadMessages.map((message) =>
      toMessageResponse(message, identities, currentUserId),
    ),
  };
}

// Loads the message history for the given thread ids in one query.
async function loadThreadMessages(
  threadIds: ObjectId[],
): Promise<Map<string, Message[]>> {
  if (threadIds.length === 0) return new Map();
  const docs = await messages()
    .find({ threadId: { $in: threadIds }, deletedAt: null })
    .sort({ createdAt: 1, _id: 1 })
    .limit(2000)
    .toArray();
  const byThread = new Map<string, Message[]>();
  for (const doc of docs) {
    const key = doc.threadId.toHexString();
    const list = byThread.get(key) ?? [];
    list.push(doc);
    byThread.set(key, list);
  }
  return byThread;
}

// Shared paginated thread query so participant inbox and admin inbox reuse the
// same safe DTO/message loading path with different filters.
async function listThreadsByFilter(
  filter: Filter<MessageThread>,
  query: ListThreadsQuery,
  currentUserId: string,
  currentUserRole: string,
): Promise<{ items: ThreadResponse[]; meta: ApiMeta }> {
  const { docs: threads, meta } = await findPage(
    messageThreads(),
    filter,
    query,
    { lastMessageAt: -1, _id: -1 },
  );

  const messagesByThread = await loadThreadMessages(
    threads.map((thread) => thread._id),
  );
  const identityIds = [
    ...new Set([
      ...threads.flatMap((thread) => thread.participantIds),
      ...[...messagesByThread.values()]
        .flat()
        .map((message) => message.senderUserId),
    ]),
  ];
  const identities = await loadUserIdentities(identityIds);

  return {
    items: threads.map((thread) =>
      toThreadResponse(
        thread,
        messagesByThread.get(thread._id.toHexString()) ?? [],
        identities,
        currentUserId,
        currentUserRole,
      ),
    ),
    meta,
  };
}

// Lists only threads where the caller is a participant.
export async function listThreads(
  context: AuthContext,
  query: ListThreadsQuery,
): Promise<{ items: ThreadResponse[]; meta: ApiMeta }> {
  return listThreadsByFilter(
    { participantIds: context.userId, deletedAt: null },
    query,
    context.userId,
    context.role,
  );
}

// Admin inbox: only admin-directed/admin-managed threads the admin belongs to.
// General donor-volunteer conversations are never exposed through this route.
const ADMIN_INBOX_CATEGORIES: ThreadCategory[] = [
  "admin_support",
  "report_escalation",
  "verification_request",
];

export async function listAdminThreads(
  context: AuthContext,
  query: ListThreadsQuery,
): Promise<{ items: ThreadResponse[]; meta: ApiMeta }> {
  return listThreadsByFilter(
    {
      participantIds: context.userId,
      category: { $in: ADMIN_INBOX_CATEGORIES },
      deletedAt: null,
    },
    query,
    context.userId,
    context.role,
  );
}

// Reads one thread only for its participants.
export async function getThread(
  context: AuthContext,
  threadId: string,
): Promise<ThreadResponse> {
  const thread = await findParticipantThread(context, threadId);

  const messagesByThread = await loadThreadMessages([thread._id]);
  const threadMessages = messagesByThread.get(thread._id.toHexString()) ?? [];
  const identities = await loadUserIdentities([
    ...new Set([
      ...thread.participantIds,
      ...threadMessages.map((message) => message.senderUserId),
    ]),
  ]);
  return toThreadResponse(
    thread,
    threadMessages,
    identities,
    context.userId,
    context.role,
  );
}

// Paginated message history for one participant-only thread.
export async function listThreadMessages(
  context: AuthContext,
  threadId: string,
  query: ListThreadsQuery,
): Promise<{ items: MessageResponse[]; meta: ApiMeta }> {
  const thread = await findParticipantThread(context, threadId);

  const filter = { threadId: thread._id, deletedAt: null };
  const { docs, meta } = await findPage(
    messages(),
    filter,
    query,
    { createdAt: 1, _id: 1 },
  );
  const identities = await loadUserIdentities([
    ...new Set(docs.map((message) => message.senderUserId)),
  ]);
  return {
    items: docs.map((message) =>
      toMessageResponse(message, identities, context.userId),
    ),
    meta,
  };
}

// Creates a routed thread plus its first message. Participants are resolved
// server-side from the policy; client-supplied recipient ids are never used.
export async function createThread(
  context: AuthContext,
  input: CreateThreadInput,
): Promise<ThreadResponse> {
  if (context.role === "admin") {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Admins reply inside existing threads instead of starting new ones.",
    );
  }
  if (context.role === "donors" && input.recipientPolicy !== "volunteer_desk") {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Donor messages are routed to the Volunteer Desk only.",
    );
  }
  if (context.role === "volunteers" && input.recipientPolicy !== "admin") {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Volunteer escalations are routed to the Admin team only.",
    );
  }

  const recipientIds = await loadRecipientIds(input.recipientPolicy);
  const participantIds = [...new Set([context.userId, ...recipientIds])];
  const category: ThreadCategory =
    input.recipientPolicy === "admin" ? "admin_support" : "general_help";
  const now = new Date();

  const thread: MessageThread = {
    _id: new ObjectId(),
    participantIds,
    subject: input.subject,
    category,
    relatedResource: null,
    status: "open",
    lastMessageAt: now,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    deletedByUserId: null,
  };
  const message: Message = {
    _id: new ObjectId(),
    threadId: thread._id,
    senderUserId: context.userId,
    body: input.message,
    readBy: [{ userId: context.userId, readAt: now }],
    createdAt: now,
    deletedAt: null,
    deletedByUserId: null,
  };

  await messageThreads().insertOne(thread);
  await messages().insertOne(message);

  const identities = await loadUserIdentities(participantIds);
  return toThreadResponse(
    thread,
    [message],
    identities,
    context.userId,
    context.role,
  );
}

// Admin-started direct message to one active volunteer. Reuses the existing
// open admin-volunteer thread when present so one counterpart keeps one chat.
export async function createAdminVolunteerThread(
  context: AuthContext,
  input: CreateAdminVolunteerThreadInput,
): Promise<ThreadResponse> {
  if (context.role !== "admin") {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Only admins can start a conversation with a volunteer.",
    );
  }

  const volunteer = await getDb()
    .collection("user")
    .findOne(
      {
        _id: new ObjectId(input.volunteerId),
        role: "volunteers",
        status: "active",
      },
      { projection: { _id: 1 } },
    );
  if (!volunteer) {
    throw new AppError(
      404,
      "VOLUNTEER_NOT_FOUND",
      "This volunteer is no longer available.",
    );
  }

  const now = new Date();
  const existing = await messageThreads().findOne(
    {
      participantIds: { $all: [context.userId, input.volunteerId] },
      category: "admin_support",
      status: "open",
      deletedAt: null,
    },
    { sort: { lastMessageAt: -1 } },
  );

  const message: Message = {
    _id: new ObjectId(),
    threadId: existing?._id ?? new ObjectId(),
    senderUserId: context.userId,
    body: input.message,
    readBy: [{ userId: context.userId, readAt: now }],
    createdAt: now,
    deletedAt: null,
    deletedByUserId: null,
  };

  let thread: MessageThread;
  if (existing) {
    thread = { ...existing, lastMessageAt: now, updatedAt: now };
    await messageThreads().updateOne(
      { _id: existing._id },
      { $set: { lastMessageAt: now, updatedAt: now } },
    );
  } else {
    thread = {
      _id: message.threadId,
      participantIds: [context.userId, input.volunteerId],
      subject: input.subject,
      category: "admin_support",
      relatedResource: null,
      status: "open",
      lastMessageAt: now,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      deletedByUserId: null,
    };
    await messageThreads().insertOne(thread);
  }
  await messages().insertOne(message);

  const messagesByThread = await loadThreadMessages([thread._id]);
  const threadMessages = messagesByThread.get(thread._id.toHexString()) ?? [];
  const identities = await loadUserIdentities([
    ...new Set([
      ...thread.participantIds,
      ...threadMessages.map((entry) => entry.senderUserId),
    ]),
  ]);
  return toThreadResponse(
    thread,
    threadMessages,
    identities,
    context.userId,
    context.role,
  );
}

// Appends a reply for an existing participant. Closed threads stay read-only.
export async function sendMessage(
  context: AuthContext,
  threadId: string,
  input: SendMessageInput,
): Promise<MessageResponse> {
  const thread = await findParticipantThread(context, threadId);
  if (thread.status === "closed") {
    throw new AppError(
      409,
      "THREAD_CLOSED",
      "This conversation is closed and can no longer receive replies.",
    );
  }

  const now = new Date();
  const message: Message = {
    _id: new ObjectId(),
    threadId: thread._id,
    senderUserId: context.userId,
    body: input.body,
    readBy: [{ userId: context.userId, readAt: now }],
    createdAt: now,
    deletedAt: null,
    deletedByUserId: null,
  };
  await messages().insertOne(message);
  await messageThreads().updateOne(
    { _id: thread._id },
    { $set: { lastMessageAt: now, updatedAt: now } },
  );

  const identities = await loadUserIdentities([context.userId]);
  return toMessageResponse(message, identities, context.userId);
}

// Volunteer/admin marks a participant thread reviewed by closing it.
export async function closeThread(
  context: AuthContext,
  threadId: string,
): Promise<ThreadResponse> {
  const thread = await findParticipantThread(context, threadId);

  if (thread.status !== "closed") {
    const now = new Date();
    await messageThreads().updateOne(
      { _id: thread._id },
      { $set: { status: "closed", updatedAt: now } },
    );
    thread.status = "closed";
    thread.updatedAt = now;
  }

  const messagesByThread = await loadThreadMessages([thread._id]);
  const threadMessages = messagesByThread.get(thread._id.toHexString()) ?? [];
  const identities = await loadUserIdentities([
    ...new Set([
      ...thread.participantIds,
      ...threadMessages.map((message) => message.senderUserId),
    ]),
  ]);
  return toThreadResponse(
    thread,
    threadMessages,
    identities,
    context.userId,
    context.role,
  );
}

// What: soft-deletes one message for its sender only.
// Why: Figma gives every participant an own-message delete control.
// How: verifies participant scope, sender ownership, marks deleted fields and
// refreshes the thread's latest visible message time.
export async function deleteMessage(
  context: AuthContext,
  threadId: string,
  messageId: string,
): Promise<{ id: string; deleted: true }> {
  const thread = await findParticipantThread(context, threadId);

  const now = new Date();
  const deleted = await messages().findOneAndUpdate(
    {
      _id: new ObjectId(messageId),
      threadId: thread._id,
      senderUserId: context.userId,
      deletedAt: null,
    },
    { $set: { deletedAt: now, deletedByUserId: context.userId } },
    { returnDocument: "after" },
  );
  if (!deleted) {
    throw new AppError(
      404,
      "MESSAGE_NOT_FOUND",
      "This message is no longer available.",
    );
  }

  const latest = await messages()
    .find({ threadId: thread._id, deletedAt: null })
    .sort({ createdAt: -1, _id: -1 })
    .limit(1)
    .next();
  await messageThreads().updateOne(
    { _id: thread._id },
    {
      $set: {
        lastMessageAt: latest ? latest.createdAt : thread.createdAt,
        updatedAt: now,
      },
    },
  );

  return { id: messageId, deleted: true };
}

// What: soft-deletes an entire conversation and every message in it.
// Why: Figma's conversation-level Delete removes all messages for the user.
// How: verifies participant scope, then marks the thread and its messages
// deleted so lists, reads and reply checks all ignore it.
export async function deleteThread(
  context: AuthContext,
  threadId: string,
): Promise<{ id: string; deleted: true }> {
  const thread = await findParticipantThread(context, threadId);

  const now = new Date();
  await Promise.all([
    messageThreads().updateOne(
      { _id: thread._id, deletedAt: null },
      {
        $set: {
          deletedAt: now,
          deletedByUserId: context.userId,
          updatedAt: now,
        },
      },
    ),
    messages().updateMany(
      { threadId: thread._id, deletedAt: null },
      { $set: { deletedAt: now, deletedByUserId: context.userId } },
    ),
  ]);

  return { id: threadId, deleted: true };
}
