import type { Prisma } from "@prisma/client";
import type { SearchResult } from "@/lib/admin/search-rules";

/*
  Provider (company) search (pure): filters and result shaping for
  app/api/company/search/route.ts. Every filter takes the signed-in company's
  id, so a provider can never find another provider's records. Certificates go
  through buildCertWhere (lib/certificates/query.ts) in the route, so search
  hides exactly what the Certificate Log hides.
*/

/** Live (not retired) standalone courses matched by title or Course ID. */
export function companyCourseSearchWhere(q: string, companyId: string): Prisma.AccreditedCourseWhereInput {
  return {
    companyId,
    eventId: null,
    retiredAt: null,
    OR: [
      { courseIdNumber: { contains: q, mode: "insensitive" } },
      { application: { courseTitle: { contains: q, mode: "insensitive" } } },
    ],
  };
}

export function companyEventSearchWhere(q: string, companyId: string): Prisma.EventWhereInput {
  return {
    companyId,
    OR: [
      { name: { contains: q, mode: "insensitive" } },
      { eventIdNumber: { contains: q, mode: "insensitive" } },
    ],
  };
}

export type CompanyCourseRow = {
  id: string;
  applicationId: string;
  courseIdNumber: string;
  expiresAt: Date;
  application: { courseTitle: string | null };
};

export function companyCourseResult(c: CompanyCourseRow, now: Date): SearchResult {
  return {
    id: c.id,
    title: c.application.courseTitle ?? c.courseIdNumber,
    meta: c.courseIdNumber,
    href: `/company/applications/${c.applicationId}`,
    tag: c.expiresAt <= now ? { label: "Expired", tone: "critical" } : undefined,
  };
}

const EVENT_TAG: Record<string, SearchResult["tag"]> = {
  DRAFT: { label: "Draft", tone: "low" },
  PENDING: { label: "In review", tone: "high" },
  REJECTED: { label: "Not approved", tone: "critical" },
};

export type CompanyEventRow = {
  id: string;
  name: string;
  eventIdNumber: string | null;
  eventDate: string | null;
  status: "DRAFT" | "PENDING" | "APPROVED" | "REJECTED";
};

export function companyEventResult(e: CompanyEventRow): SearchResult {
  return {
    id: e.id,
    title: e.name || "Untitled event",
    meta: [e.eventIdNumber, e.eventDate].filter(Boolean).join(" · ") || "Event",
    // A draft opens only by its explicit id (ensureEventDraft never resumes implicitly).
    href: e.status === "DRAFT" ? `/company/events/new?eventId=${e.id}` : `/company/events/${e.id}`,
    tag: EVENT_TAG[e.status],
  };
}

export type CompanyCertRow = {
  id: string;
  attendeeName: string;
  attendeeEmail: string;
  issuedAt: Date;
  course: { courseIdNumber: string; application: { courseTitle: string | null } } | null;
  event: { name: string } | null;
};

/** One certificate; opens the Certificate Log filtered to the attendee's email. */
export function companyCertResult(c: CompanyCertRow): SearchResult {
  const what = c.course?.application.courseTitle ?? c.course?.courseIdNumber ?? c.event?.name ?? "Certificate";
  const when = c.issuedAt.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  return {
    id: c.id,
    title: c.attendeeName || c.attendeeEmail,
    meta: [c.attendeeEmail, what, when].join(" · "),
    href: `/company/certificates?${new URLSearchParams({ q: c.attendeeEmail })}`,
  };
}
