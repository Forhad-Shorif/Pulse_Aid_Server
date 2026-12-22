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
import { AppError } from "../../lib/errors/app-error.js";
import type { ApiMeta } from "../../lib/http/response.js";
import type { AuthContext } from "../../types/auth.js";
import type {
  CreateThreadInput,
  ListThreadsQuery,
  SendMessageInput,
} from "./messages.validation.js";

// Safe participant identity used to label messages without exposing emails.
type Identity = { name: string; role: string };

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

// Loads display identities for message senders in one batch.
async function loadIdentities(userIds: string[]): Promise<Map<string, Identity>> {
  const objectIds = userIds
    .filter((id) => ObjectId.isValid(id))
    .map((id) => new ObjectId(id));
  if (objectIds.length === 0) return new Map();

  const users = await getDb()
    .collection("user")
    .find(
      { _id: { $in: objectIds } },
      { projection: { _id: 1, name: 1, role: 1 } },
    )
    .toArray();
  const byId = new Map<string, Identity>();
  for (const user of users) {
    const id =
      user._id instanceof ObjectId
        ? user._id.toHexString()
        : String(user._id);
    byId.set(id, {
      name: typeof user.name === "string" ? user.name : "",
      role: typeof user.role === "string" ? user.role : "donors",
    });
  }
  return byId;
}

// Finds active user ids for a routing policy. Donor messages reach every
// active volunteer; volunteer escalations reach every active admin.
async function loadRecipientIds(policy: "volunteer_desk" | "admin") {
  const role = policy === "admin" ? "admin" : "volunteers";
  const users = await getDb()
    .collection("user")
    .find(
      { role, status: "active" },
      { projection: { _id: 1 } },
    )
    .toArray();
  return users.map((user) =>
    user._id instanceof ObjectId ? user._id.toHexString() : String(user._id),
  );
}

// Maps one message to the safe DTO and marks own messages deletable.
function toMessageResponse(
  doc: Message,
  identities: Map<string, Identity>,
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

// Resolves the role on the other side of the conversation from real thread
// participants, so the inbox badge reflects who the user is talking to.
function resolveCounterpartRole(
  participantIds: string[],
  identities: Map<string, Identity>,
  currentUserId: string,
  currentUserRole: string,
): string {
  let fallback = "";
  for (const id of participantIds) {
    if (id === currentUserId) continue;
    const role = identities.get(id)?.role;
    if (!role) continue;
    if (role !== currentUserRole) return role;
    if (!fallback) fallback = role;
  }
  return fallback;
}

// Builds thread DTOs from threads plus their already-loaded messages.
function toThreadResponse(
  thread: MessageThread,
  threadMessages: Message[],
  identities: Map<string, Identity>,
  currentUserId: string,
  currentUserRole: string,
): ThreadResponse {
  return {
    id: thread._id.toHexString(),
    subject: thread.subject,
    category: thread.category,
    counterpartRole: resolveCounterpartRole(
      thread.participantIds,
      identities,
      currentUserId,
      currentUserRole,
    ),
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
  const [threads, total] = await Promise.all([
    messageThreads()
      .find(filter)
      .sort({ lastMessageAt: -1, _id: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .toArray(),
    messageThreads().countDocuments(filter),
  ]);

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
  const identities = await loadIdentities(identityIds);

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
    meta: { page: query.page, limit: query.limit, total },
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
  const thread = await messageThreads().findOne({
    _id: new ObjectId(threadId),
    participantIds: context.userId,
    deletedAt: null,
  });
  if (!thread) throw threadNotFound();

  const messagesByThread = await loadThreadMessages([thread._id]);
  const threadMessages = messagesByThread.get(thread._id.toHexString()) ?? [];
  const identities = await loadIdentities([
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
  const thread = await messageThreads().findOne({
    _id: new ObjectId(threadId),
    participantIds: context.userId,
    deletedAt: null,
  });
  if (!thread) throw threadNotFound();

  const filter = { threadId: thread._id, deletedAt: null };
  const [docs, total] = await Promise.all([
    messages()
      .find(filter)
      .sort({ createdAt: 1, _id: 1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .toArray(),
    messages().countDocuments(filter),
  ]);
  const identities = await loadIdentities([
    ...new Set(docs.map((message) => message.senderUserId)),
  ]);
  return {
    items: docs.map((message) =>
      toMessageResponse(message, identities, context.userId),
    ),
    meta: { page: query.page, limit: query.limit, total },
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

  const identities = await loadIdentities(participantIds);
  return toThreadResponse(
    thread,
    [message],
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
  const thread = await messageThreads().findOne({
    _id: new ObjectId(threadId),
    participantIds: context.userId,
    deletedAt: null,
  });
  if (!thread) throw threadNotFound();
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

  const identities = await loadIdentities([context.userId]);
  return toMessageResponse(message, identities, context.userId);
}

// Volunteer/admin marks a participant thread reviewed by closing it.
export async function closeThread(
  context: AuthContext,
  threadId: string,
): Promise<ThreadResponse> {
  const thread = await messageThreads().findOne({
    _id: new ObjectId(threadId),
    participantIds: context.userId,
    deletedAt: null,
  });
  if (!thread) throw threadNotFound();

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
  const identities = await loadIdentities([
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
  const thread = await messageThreads().findOne({
    _id: new ObjectId(threadId),
    participantIds: context.userId,
    deletedAt: null,
  });
  if (!thread) throw threadNotFound();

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
  const thread = await messageThreads().findOne({
    _id: new ObjectId(threadId),
    participantIds: context.userId,
    deletedAt: null,
  });
  if (!thread) throw threadNotFound();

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
