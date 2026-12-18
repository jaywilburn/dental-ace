import type { Prisma } from "@prisma/client";
import type { SearchResult } from "@/lib/admin/search-rules";

/*
  Review queue and reviewer search (pure; no DB). The queue page splits pending
  items into "Waiting for your vote" and "You already approved"; the sidebar
  badge counts the first group; the reviewer search (app/api/reviewer/search)
  shapes its rows here. A committee member's to-do list is "what have I not
  voted on yet", so that is what leads the page.
*/

const DAY_MS = 86_400_000;
/** Items waiting at least this many days are marked as aging. */
export const AGING_DAYS = 5;

export function daysWaiting(submitted: Date, now: Date): number {
  return Math.max(0, Math.floor((now.getTime() - submitted.getTime()) / DAY_MS));
}

/** "Waiting today" / "Waiting 1 day" / "Waiting 6 days", aging from AGING_DAYS on. */
export function waitLabel(submitted: Date, now: Date): { text: string; aging: boolean } {
  const days = daysWaiting(submitted, now);
  const text = days === 0 ? "Waiting today" : `Waiting ${days} ${days === 1 ? "day" : "days"}`;
  return { text, aging: days >= AGING_DAYS };
}

/** Splits pending items by whether the viewer has a live approval on them, keeping order. */
export function splitByVote<T extends { id: string }>(
  items: T[],
  approvers: Map<string, string[]>,
  viewerId: string,
): { waiting: T[]; approved: T[] } {
  const waiting: T[] = [];
  const approved: T[] = [];
  for (const item of items) {
    (approvers.get(item.id)?.includes(viewerId) ? approved : waiting).push(item);
  }
  return { waiting, approved };
}

/* ---------------------------------------------------------------- search */

export function applicationSearchWhere(q: string): Prisma.CourseApplicationWhereInput {
  return {
    // Inline event-scoped sessions are reviewed through their event.
    eventId: null,
    status: { in: ["PENDING", "APPROVED", "REJECTED"] },
    OR: [
      { courseTitle: { contains: q, mode: "insensitive" } },
      { company: { name: { contains: q, mode: "insensitive" } } },
      { accreditedCourse: { courseIdNumber: { contains: q, mode: "insensitive" } } },
    ],
  };
}

export function eventSearchWhere(q: string): Prisma.EventWhereInput {
  return {
    status: { in: ["PENDING", "APPROVED", "REJECTED"] },
    OR: [
      { name: { contains: q, mode: "insensitive" } },
      { eventIdNumber: { contains: q, mode: "insensitive" } },
      { company: { name: { contains: q, mode: "insensitive" } } },
    ],
  };
}

type DecisionStatus = "DRAFT" | "PENDING" | "APPROVED" | "REJECTED";

function statusTag(status: DecisionStatus): SearchResult["tag"] {
  if (status === "PENDING") return { label: "Pending", tone: "high" };
  if (status === "REJECTED") return { label: "Rejected", tone: "critical" };
  return { label: "Approved", tone: "low" };
}

export type ApplicationSearchRow = {
  id: string;
  courseTitle: string | null;
  status: DecisionStatus;
  company: { name: string };
  accreditedCourse: { courseIdNumber: string } | null;
};

export function applicationResult(a: ApplicationSearchRow): SearchResult {
  return {
    id: a.id,
    title: a.courseTitle ?? "Untitled course",
    meta: [a.company.name, a.accreditedCourse?.courseIdNumber].filter(Boolean).join(" · "),
    href: `/reviewer/${a.id}`,
    tag: statusTag(a.status),
  };
}

export type EventSearchRow = {
  id: string;
  name: string;
  eventIdNumber: string | null;
  status: DecisionStatus;
  company: { name: string };
};

export function eventResult(e: EventSearchRow): SearchResult {
  return {
    id: e.id,
    title: e.name || "Untitled event",
    meta: [e.company.name, e.eventIdNumber].filter(Boolean).join(" · "),
    href: `/reviewer/events/${e.id}`,
    tag: statusTag(e.status),
  };
}
