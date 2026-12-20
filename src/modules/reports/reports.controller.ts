import type { Request, Response } from "express";

import { sendSuccess } from "../../lib/http/response.js";
import { getAuth } from "../../middleware/authenticate.js";
import {
  createReport,
  listMyReports,
  listReportQueue,
  reviewReport,
} from "./reports.service.js";
import {
  createReportSchema,
  listReportsQuerySchema,
  reportIdSchema,
  reviewReportSchema,
} from "./reports.validation.js";

// GET /api/v1/reports/my — the caller's own report history.
export async function listMyReportsController(
  req: Request,
  res: Response,
): Promise<void> {
  const query = listReportsQuerySchema.parse(req.query);
  const { items, meta } = await listMyReports(getAuth(req), query);
  sendSuccess(res, items, { message: "Your reports loaded", meta });
}

// GET /api/v1/reports/queue — volunteer/admin review queue.
export async function listReportQueueController(
  req: Request,
  res: Response,
): Promise<void> {
  const query = listReportsQuerySchema.parse(req.query);
  const { items, meta } = await listReportQueue(getAuth(req), query);
  sendSuccess(res, items, { message: "Report queue loaded", meta });
}

// POST /api/v1/reports — donor/community report submission.
export async function createReportController(
  req: Request,
  res: Response,
): Promise<void> {
  const input = createReportSchema.parse(req.body);
  const created = await createReport(getAuth(req), input);
  sendSuccess(res, created, {
    status: 201,
    message: "Report submitted to the volunteer review queue",
  });
}

// PATCH /api/v1/reports/:id/review — verify, dismiss, escalate or resolve.
export async function reviewReportController(
  req: Request,
  res: Response,
): Promise<void> {
  const reportId = reportIdSchema.parse(req.params.id);
  const input = reviewReportSchema.parse(req.body);
  const updated = await reviewReport(getAuth(req), reportId, input);
  sendSuccess(res, updated, { message: "Report review saved" });
}
