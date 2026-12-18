import type { DeficiencyStatus, Prisma } from "@prisma/client";

/*
  Deficiency filters and deadline wording for the Verify board (pure).
  "Overdue" means escalated, or still pending past its deadline (the daily
  check may not have escalated it yet). "Due soon" is pending with a deadline
  in the next DUE_SOON_DAYS. Shared by /board/deficiencies and the overview
  inbox (lib/board/attention.ts) so both count the same rows.
*/

export const DUE_SOON_DAYS = 7;

export const DEFICIENCY_FILTERS = ["PENDING", "OVERDUE", "DUE_SOON", "ESCALATED", "RESOLVED", "ALL"] as const;
export type DeficiencyFilter = (typeof DEFICIENCY_FILTERS)[number];

export const DEFICIENCY_FILTER_LABEL: Record<DeficiencyFilter, string> = {
  PENDING: "Pending",
  OVERDUE: "Overdue",
  DUE_SOON: "Due within 7 days",
  ESCALATED: "Escalated",
  RESOLVED: "Resolved",
  ALL: "All",
};

export function parseDeficiencyFilter(raw: string | undefined): DeficiencyFilter {
  const v = (raw ?? "").toUpperCase();
  return (DEFICIENCY_FILTERS as readonly string[]).includes(v) ? (v as DeficiencyFilter) : "PENDING";
}

/** Prisma filter for one board's deficiencies under a filter. */
export function deficiencyWhere(boardId: string, filter: DeficiencyFilter, now: Date): Prisma.DeficiencyWhereInput {
  const base: Prisma.DeficiencyWhereInput = { batch: { boardId } };
  const soon = new Date(now.getTime() + DUE_SOON_DAYS * 24 * 60 * 60 * 1000);
  switch (filter) {
    case "ALL":
      return base;
    case "OVERDUE":
      return { ...base, OR: [{ status: "ESCALATED" }, { status: "PENDING", deadlineAt: { lt: now } }] };
    case "DUE_SOON":
      return { ...base, status: "PENDING", deadlineAt: { gte: now, lte: soon } };
    default:
      return { ...base, status: filter };
  }
}

export type DeadlineInfo = { label: string; tone: "critical" | "high" | "low" | null };

/** How a deficiency's deadline reads in a table cell. */
export function deadlineInfo(deadlineAt: Date | null, status: DeficiencyStatus, now: Date): DeadlineInfo {
  if (status === "RESOLVED") return { label: "Resolved", tone: null };
  if (!deadlineAt) return { label: "No notice sent", tone: "low" };
  const DAY = 24 * 60 * 60 * 1000;
  const diff = deadlineAt.getTime() - now.getTime();
  // Past the deadline by any amount is overdue, matching deficiencyWhere("OVERDUE").
  if (diff < 0 || status === "ESCALATED") {
    if (diff >= 0) return { label: "Escalated", tone: "critical" };
    const late = Math.max(1, Math.round(-diff / DAY));
    return { label: `Overdue by ${late} ${late === 1 ? "day" : "days"}`, tone: "critical" };
  }
  const days = Math.ceil(diff / DAY);
  if (days === 0) return { label: "Due today", tone: "critical" };
  if (days <= DUE_SOON_DAYS) return { label: `Due in ${days} ${days === 1 ? "day" : "days"}`, tone: "high" };
  return { label: `Due in ${days} days`, tone: null };
}
