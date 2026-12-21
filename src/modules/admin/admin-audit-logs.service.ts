import type { Filter } from "mongodb";

import { auditLogs, type AuditLog } from "../../db/collections.js";
import type { ApiMeta } from "../../lib/http/response.js";
import type { AdminListAuditLogsQuery } from "./admin.validation.js";

// Read-only audit row exposed to authorized admins. Records are append-only
// and metadata never stores passwords, tokens or payment secrets.
export type AdminAuditLogResponse = {
  id: string;
  actorUserId: string;
  action: string;
  targetType: string;
  targetId: string;
  metadata: Record<string, unknown>;
  requestId: string;
  createdAt: string;
};

// Maps one stored audit entry to the admin-safe DTO.
function toAdminAuditLogResponse(doc: AuditLog): AdminAuditLogResponse {
  return {
    id: doc._id.toHexString(),
    actorUserId: doc.actorUserId,
    action: doc.action,
    targetType: doc.targetType,
    targetId: doc.targetId,
    metadata: doc.metadata,
    requestId: doc.requestId,
    createdAt: doc.createdAt.toISOString(),
  };
}

// Paginated audit history for admins; filters stay on allow-listed columns.
export async function listAdminAuditLogs(
  query: AdminListAuditLogsQuery,
): Promise<{ items: AdminAuditLogResponse[]; meta: ApiMeta }> {
  const filter: Filter<AuditLog> = {};
  if (query.action) filter.action = query.action;
  if (query.targetType) filter.targetType = query.targetType;

  const [docs, total] = await Promise.all([
    auditLogs()
      .find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .toArray(),
    auditLogs().countDocuments(filter),
  ]);

  return {
    items: docs.map(toAdminAuditLogResponse),
    meta: { page: query.page, limit: query.limit, total },
  };
}
