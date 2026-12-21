import { randomUUID } from "node:crypto";
import { ObjectId } from "mongodb";

import { auditLogs } from "../../db/collections.js";

export type AuditLogInput = {
  actorUserId: string;
  action: string;
  targetType: string;
  targetId: string;
  metadata?: Record<string, unknown>;
  requestId?: string;
};

// What: appends one security audit record for an admin/moderation action.
// Why: accountability must survive without exposing raw auth or payment secrets.
// How: writes an immutable document with a stable action name, target reference,
// safe metadata and a generated request id when the caller did not supply one.
export async function recordAuditLog(input: AuditLogInput): Promise<void> {
  await auditLogs().insertOne({
    _id: new ObjectId(),
    actorUserId: input.actorUserId,
    action: input.action,
    targetType: input.targetType,
    targetId: input.targetId,
    metadata: input.metadata ?? {},
    requestId: input.requestId ?? randomUUID(),
    createdAt: new Date(),
  });
}
