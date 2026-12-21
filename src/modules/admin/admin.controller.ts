import type { Request, Response } from "express";

import { sendSuccess } from "../../lib/http/response.js";
import { listAdminAuditLogs } from "./admin-audit-logs.service.js";
import { listAdminPayments } from "./admin-payments.service.js";
import {
  adminListAuditLogsQuerySchema,
  adminListPaymentsQuerySchema,
} from "./admin.validation.js";

// Both endpoints are mounted only on adminRoutes behind authenticate +
// requireRole("admin"), and return safe operational/audit DTOs only.

// GET /api/v1/admin/payments — safe payment operational metadata list.
export async function listAdminPaymentsController(
  req: Request,
  res: Response,
): Promise<void> {
  const query = adminListPaymentsQuerySchema.parse(req.query);
  const { items, meta } = await listAdminPayments(query);
  sendSuccess(res, items, { message: "Payment transactions loaded", meta });
}

// GET /api/v1/admin/audit-logs — read-only append-only audit history.
export async function listAdminAuditLogsController(
  req: Request,
  res: Response,
): Promise<void> {
  const query = adminListAuditLogsQuerySchema.parse(req.query);
  const { items, meta } = await listAdminAuditLogs(query);
  sendSuccess(res, items, { message: "Audit logs loaded", meta });
}
