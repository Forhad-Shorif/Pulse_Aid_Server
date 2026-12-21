import { ObjectId, type Filter } from "mongodb";

import { getDb } from "../../db/client.js";
import {
  reports,
  type Report,
  type ReportCategory,
  type ReportStatus,
  type ReportTargetType,
} from "../../db/collections.js";
import { recordAuditLog } from "../../lib/audit/audit-log.js";
import { AppError } from "../../lib/errors/app-error.js";
import type { ApiMeta } from "../../lib/http/response.js";
import type { AuthContext } from "../../types/auth.js";
import type {
  CreateReportInput,
  ListReportsQuery,
  ReviewReportInput,
} from "./reports.validation.js";

// Safe report shape for the reporter, volunteer queue and admin queue.
export type ReportResponse = {
  id: string;
  targetType: ReportTargetType;
  targetId: string;
  reportedPerson: string;
  category: ReportCategory;
  issue: string;
  details: string;
  reporterName: string;
  status: ReportStatus;
  assignedVolunteerId: string | null;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
};

// Shared 404 so missing and unauthorized reports answer identically.
function reportNotFound(): AppError {
  return new AppError(
    404,
    "REPORT_NOT_FOUND",
    "This report is no longer available.",
  );
}

// Derives a short issue summary from the stored details.
function issueSummary(details: string): string {
  return (details.split("\n")[0] ?? "").slice(0, 160);
}

// Maps a stored report to the API DTO.
function toReportResponse(doc: Report, reporterName: string): ReportResponse {
  return {
    id: doc._id.toHexString(),
    targetType: doc.targetType,
    targetId: doc.targetId,
    reportedPerson: doc.targetId,
    category: doc.category,
    issue: issueSummary(doc.details),
    details: doc.details,
    reporterName,
    status: doc.status,
    assignedVolunteerId: doc.assignedVolunteerId,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
    resolvedAt: doc.resolvedAt ? doc.resolvedAt.toISOString() : null,
  };
}

// Loads reporter display names for a batch of reports.
async function loadReporterNames(
  userIds: string[],
): Promise<Map<string, string>> {
  const objectIds = userIds
    .filter((id) => ObjectId.isValid(id))
    .map((id) => new ObjectId(id));
  if (objectIds.length === 0) return new Map();

  const users = await getDb()
    .collection("user")
    .find(
      { _id: { $in: objectIds } },
      { projection: { _id: 1, name: 1 } },
    )
    .toArray();
  const byId = new Map<string, string>();
  for (const user of users) {
    const id =
      user._id instanceof ObjectId
        ? user._id.toHexString()
        : String(user._id);
    byId.set(id, typeof user.name === "string" ? user.name : "");
  }
  return byId;
}

// Loads one reporter name for a mutation response.
async function loadReporterName(userId: string): Promise<string> {
  return (await loadReporterNames([userId])).get(userId) ?? "";
}

// Reporter history: only the caller's own submitted reports.
export async function listMyReports(
  context: AuthContext,
  query: ListReportsQuery,
): Promise<{ items: ReportResponse[]; meta: ApiMeta }> {
  const filter: Filter<Report> = { reporterUserId: context.userId };
  const [docs, total] = await Promise.all([
    reports()
      .find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .toArray(),
    reports().countDocuments(filter),
  ]);
  return {
    items: docs.map((doc) => toReportResponse(doc, context.name)),
    meta: { page: query.page, limit: query.limit, total },
  };
}

// Review queue: volunteers see unassigned/submitted plus their own claimed
// reports; admins see the whole moderation queue for final decisions.
export async function listReportQueue(
  context: AuthContext,
  query: ListReportsQuery,
): Promise<{ items: ReportResponse[]; meta: ApiMeta }> {
  const filter: Filter<Report> =
    context.role === "admin"
      ? {}
      : {
          status: { $in: ["submitted", "under_review"] },
          $or: [
            { assignedVolunteerId: null },
            { assignedVolunteerId: context.userId },
          ],
        };

  const [docs, total] = await Promise.all([
    reports()
      .find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .toArray(),
    reports().countDocuments(filter),
  ]);
  const reporters = await loadReporterNames([
    ...new Set(docs.map((doc) => doc.reporterUserId)),
  ]);
  return {
    items: docs.map((doc) =>
      toReportResponse(doc, reporters.get(doc.reporterUserId) ?? ""),
    ),
    meta: { page: query.page, limit: query.limit, total },
  };
}

// Creates a submitted report owned by the signed-in reporter. The reported
// account reference is the target id; issue text is folded into the details.
export async function createReport(
  context: AuthContext,
  input: CreateReportInput,
): Promise<ReportResponse> {
  const targetId = (input.targetId || input.reportedPerson || "").trim();
  if (!targetId) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "Enter the reported person or account.",
    );
  }
  const details = input.issue
    ? `${input.issue}\n\n${input.details}`
    : input.details;

  const now = new Date();
  const doc: Report = {
    _id: new ObjectId(),
    reporterUserId: context.userId,
    targetType: input.targetType,
    targetId,
    category: input.category,
    details,
    status: "submitted",
    assignedVolunteerId: null,
    createdAt: now,
    updatedAt: now,
    resolvedAt: null,
  };
  await reports().insertOne(doc);
  return toReportResponse(doc, context.name);
}

// Applies a volunteer/admin review action. Volunteers may only work on
// unassigned or self-assigned reports and cannot make the final resolution.
export async function reviewReport(
  context: AuthContext,
  reportId: string,
  input: ReviewReportInput,
): Promise<ReportResponse> {
  const existing = await reports().findOne({ _id: new ObjectId(reportId) });
  if (!existing) throw reportNotFound();

  if (existing.status === "resolved" || existing.status === "dismissed") {
    throw new AppError(
      409,
      "REPORT_ALREADY_FINAL",
      "This report already has a final decision.",
    );
  }
  if (
    context.role === "volunteers" &&
    existing.assignedVolunteerId &&
    existing.assignedVolunteerId !== context.userId
  ) {
    throw new AppError(
      403,
      "REPORT_NOT_ASSIGNED",
      "This report is assigned to another volunteer.",
    );
  }
  if (context.role === "volunteers" && input.action === "resolve") {
    throw new AppError(
      403,
      "ADMIN_ONLY",
      "Only an admin can resolve a report finally.",
    );
  }
  if (context.role === "volunteers" && existing.status === "escalated") {
    throw new AppError(
      409,
      "REPORT_ESCALATED",
      "This report is already with the Admin team.",
    );
  }

  const nextStatus: ReportStatus =
    input.action === "verify"
      ? "under_review"
      : input.action === "dismiss"
        ? "dismissed"
        : input.action === "resolve"
          ? "resolved"
          : "escalated";
  const isFinal = nextStatus === "resolved" || nextStatus === "dismissed";
  const now = new Date();

  const filter: Filter<Report> = {
    _id: existing._id,
    status: existing.status,
  };
  if (context.role === "volunteers") {
    filter.$or = [
      { assignedVolunteerId: null },
      { assignedVolunteerId: context.userId },
    ];
  }

  const updated = await reports().findOneAndUpdate(
    filter,
    {
      $set: {
        status: nextStatus,
        updatedAt: now,
        resolvedAt: isFinal ? now : existing.resolvedAt,
        ...(context.role === "volunteers"
          ? {
              assignedVolunteerId:
                existing.assignedVolunteerId ?? context.userId,
            }
          : {}),
      },
    },
    { returnDocument: "after" },
  );
  if (!updated) {
    throw new AppError(
      409,
      "REPORT_STATUS_CHANGED",
      "This report changed. Reload and try again.",
    );
  }

  await recordAuditLog({
    actorUserId: context.userId,
    action: "report.review",
    targetType: "report",
    targetId: reportId,
    metadata: {
      action: input.action,
      fromStatus: existing.status,
      toStatus: nextStatus,
      assignedVolunteerId: updated.assignedVolunteerId,
    },
  });

  return toReportResponse(
    updated,
    await loadReporterName(updated.reporterUserId),
  );
}
