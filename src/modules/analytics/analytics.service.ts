import { getDb } from "../../db/client.js";
import {
  BLOOD_GROUPS,
  donationRequests,
  fundings,
  type BloodGroup,
  type RequestStatus,
} from "../../db/collections.js";
import type { AuthContext } from "../../types/auth.js";
import type { AnalyticsQuery } from "./analytics.validation.js";

const DHAKA_TZ = "Asia/Dhaka";

// Number of buckets shown for each dashboard range selector.
const RANGE_CONFIG = {
  day: { count: 7 },
  week: { count: 8 },
  month: { count: 6 },
} as const;

// Volunteer-safe dashboard aggregate: totals, status counts, pending-by-group
// and a bounded request-created trend. No individual payment/funding records.
export type VolunteerAnalyticsResponse = {
  range: AnalyticsQuery["range"];
  totals: {
    totalDonors: number;
    totalFunding: number;
    totalRequests: number;
  };
  statusCounts: Record<RequestStatus, number>;
  pendingByGroup: { bloodGroup: BloodGroup; count: number }[];
  trend: { label: string; count: number }[];
};

// Formats an instant as the Bangladesh calendar date key (YYYY-MM-DD).
function dhakaDateKey(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: DHAKA_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

// Calendar math helper: shifts a YYYY-MM-DD key by whole days.
function shiftDays(key: string, days: number): string {
  const date = new Date(`${key}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

// Monday-based week start for a calendar date key.
function weekStartKey(key: string): string {
  const date = new Date(`${key}T00:00:00Z`);
  const offset = (date.getUTCDay() + 6) % 7;
  return shiftDays(key, -offset);
}

// Shifts a YYYY-MM month key by whole months.
function shiftMonth(key: string, months: number): string {
  const [yearPart = "1970", monthPart = "1"] = key.split("-");
  const date = new Date(
    Date.UTC(Number(yearPart), Number(monthPart) - 1 + months, 1),
  );
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

// Builds the ordered bucket labels plus the earliest Dhaka instant that the
// Mongo `$match` should include.
function buildBuckets(range: AnalyticsQuery["range"]): {
  labels: string[];
  start: Date;
} {
  const now = new Date();
  const today = dhakaDateKey(now);
  const count = RANGE_CONFIG[range].count;

  if (range === "day") {
    const labels = Array.from({ length: count }, (_, index) =>
      shiftDays(today, index - (count - 1)),
    );
    return { labels, start: new Date(`${labels[0]}T00:00:00+06:00`) };
  }

  if (range === "week") {
    const currentWeek = weekStartKey(today);
    const labels = Array.from({ length: count }, (_, index) =>
      shiftDays(currentWeek, -7 * (count - 1 - index)),
    );
    return { labels, start: new Date(`${labels[0]}T00:00:00+06:00`) };
  }

  const currentMonth = today.slice(0, 7);
  const labels = Array.from({ length: count }, (_, index) =>
    shiftMonth(currentMonth, index - (count - 1)),
  );
  return { labels, start: new Date(`${labels[0]}-01T00:00:00+06:00`) };
}

// Runs the bounded trend aggregation grouped into Dhaka-aware buckets.
async function loadTrend(
  range: AnalyticsQuery["range"],
): Promise<{ label: string; count: number }[]> {
  const { labels, start } = buildBuckets(range);

  const bucketExpression =
    range === "day"
      ? {
          $dateToString: {
            format: "%Y-%m-%d",
            date: "$createdAt",
            timezone: DHAKA_TZ,
          },
        }
      : range === "week"
        ? {
            $dateToString: {
              format: "%Y-%m-%d",
              date: {
                $dateTrunc: {
                  date: "$createdAt",
                  unit: "week",
                  timezone: DHAKA_TZ,
                  startOfWeek: "mon",
                },
              },
              timezone: DHAKA_TZ,
            },
          }
        : {
            $dateToString: {
              format: "%Y-%m",
              date: "$createdAt",
              timezone: DHAKA_TZ,
            },
          };

  const rows = await donationRequests()
    .aggregate<{ _id: string; count: number }>([
      { $match: { deletedAt: null, createdAt: { $gte: start } } },
      { $group: { _id: bucketExpression, count: { $sum: 1 } } },
    ])
    .toArray();
  const counts = new Map(rows.map((row) => [row._id, row.count]));
  return labels.map((label) => ({ label, count: counts.get(label) ?? 0 }));
}

// Loads the shared staff dashboard aggregate from live collections. Funding
// comes only from verified successful ledger entries, never raw payment rows.
async function loadPlatformAnalytics(
  query: AnalyticsQuery,
): Promise<VolunteerAnalyticsResponse> {
  const db = getDb();
  const [totalDonors, totalRequests, statusRows, pendingRows, trend, fundingRows] =
    await Promise.all([
      db
        .collection("user")
        .countDocuments({ role: "donors", status: "active" }),
      donationRequests().countDocuments({ deletedAt: null }),
      donationRequests()
        .aggregate<{ _id: RequestStatus; count: number }>([
          { $match: { deletedAt: null } },
          { $group: { _id: "$status", count: { $sum: 1 } } },
        ])
        .toArray(),
      donationRequests()
        .aggregate<{ _id: BloodGroup; count: number }>([
          { $match: { deletedAt: null, status: "pending" } },
          { $group: { _id: "$recipient.bloodGroup", count: { $sum: 1 } } },
        ])
        .toArray(),
      loadTrend(query.range),
      fundings()
        .aggregate<{ totalPoisha: number }>([
          { $match: { status: "successful", currency: "BDT" } },
          { $group: { _id: null, totalPoisha: { $sum: "$amountPoisha" } } },
        ])
        .toArray(),
    ]);

  const statusCounts: Record<RequestStatus, number> = {
    pending: 0,
    inprogress: 0,
    done: 0,
    canceled: 0,
  };
  for (const row of statusRows) {
    if (row._id in statusCounts) statusCounts[row._id] = row.count;
  }

  const pendingMap = new Map(
    pendingRows.map((row) => [row._id, row.count]),
  );
  const totalPoisha = Number(fundingRows[0]?.totalPoisha ?? 0);

  return {
    range: query.range,
    totals: {
      totalDonors,
      totalFunding: Math.round(totalPoisha) / 100,
      totalRequests,
    },
    statusCounts,
    pendingByGroup: BLOOD_GROUPS.map((bloodGroup) => ({
      bloodGroup,
      count: pendingMap.get(bloodGroup) ?? 0,
    })),
    trend,
  };
}

// Volunteer dashboard aggregate: same safe platform summary, no payment rows.
export async function getVolunteerAnalytics(
  _context: AuthContext,
  query: AnalyticsQuery,
): Promise<VolunteerAnalyticsResponse> {
  return loadPlatformAnalytics(query);
}

// Admin dashboard aggregate: authoritative KPI totals and bounded chart data.
export async function getAdminAnalytics(
  _context: AuthContext,
  query: AnalyticsQuery,
): Promise<VolunteerAnalyticsResponse> {
  return loadPlatformAnalytics(query);
}
