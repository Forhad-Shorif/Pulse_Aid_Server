import { z } from "zod";

import {
  REPORT_CATEGORIES,
  REPORT_TARGET_TYPES,
} from "../../db/collections.js";
import {
  objectIdSchema,
  paginationQueryFields,
} from "../../lib/validation/common.js";

// Donor report form: the UI collects an account reference, an issue summary
// and details. Canonical target/category fields are accepted too so the API
// stays aligned with the shared reports contract.
export const createReportSchema = z
  .object({
    targetType: z.enum(REPORT_TARGET_TYPES).optional().default("user"),
    targetId: z.string().trim().max(200).optional(),
    category: z.enum(REPORT_CATEGORIES).optional().default("other"),
    details: z
      .string()
      .trim()
      .min(10, "Describe the issue in at least 10 characters")
      .max(2000),
    reportedPerson: z.string().trim().max(200).optional(),
    issue: z.string().trim().max(200).optional(),
  })
  .refine((value) => Boolean(value.targetId || value.reportedPerson), {
    path: ["reportedPerson"],
    message: "Enter the reported person or account.",
  });

// Volunteer/admin review actions. Volunteers never resolve; Admin owns final
// resolution, while both may escalate or dismiss within their scope.
export const reviewReportSchema = z.object({
  action: z.enum(["verify", "dismiss", "escalate", "resolve"]),
});

// MongoDB ObjectIds arrive as strings; anything else is an invalid id.
export const reportIdSchema = objectIdSchema("Invalid report id");

// Report history/queue pagination.
export const listReportsQuerySchema = z.object(paginationQueryFields(20));

export type CreateReportInput = z.infer<typeof createReportSchema>;
export type ReviewReportInput = z.infer<typeof reviewReportSchema>;
export type ListReportsQuery = z.infer<typeof listReportsQuerySchema>;
