import { z } from "zod";
import type { Prisma } from "@prisma/client";

/*
  Admin global search (pure). The route at app/api/admin/search/route.ts runs
  the queries; this module validates the query, builds the user filter, and
  turns rows into the grouped results the top-bar search shows. Every result
  links to a page that already exists, so search adds no new admin surface.
*/

export const SEARCH_MIN = 2;
export const SEARCH_MAX = 100;
export const SEARCH_PER_GROUP = 5;

export const searchQuerySchema = z.object({
  q: z
    .string()
    .transform((s) => s.trim().replace(/\s+/g, " "))
    .pipe(z.string().min(SEARCH_MIN).max(SEARCH_MAX)),
});

export type SearchGroupKey = "people" | "companies" | "certificates" | "courses";

export const SEARCH_GROUP_LABEL: Record<SearchGroupKey, string> = {
  people: "People",
  companies: "Companies",
  certificates: "Certificates",
  courses: "Courses",
};

export type SearchResult = {
  id: string;
  title: string;
  meta: string;
  href: string;
  tag?: { label: string; tone: "critical" | "high" | "low" };
};

export type SearchGroup = { key: SearchGroupKey; label: string; results: SearchResult[] };

/** People match on email or either name; "jane smith" also matches first + last. */
export function userSearchWhere(q: string): Prisma.UserWhereInput {
  const parts = q.split(" ");
  const or: Prisma.UserWhereInput[] = [
    { email: { contains: q, mode: "insensitive" } },
    { firstName: { contains: q, mode: "insensitive" } },
    { lastName: { contains: q, mode: "insensitive" } },
  ];
  if (parts.length >= 2) {
    or.push({
      AND: [
        { firstName: { contains: parts[0], mode: "insensitive" } },
        { lastName: { contains: parts.slice(1).join(" "), mode: "insensitive" } },
      ],
    });
  }
  return { OR: or };
}

export type UserRow = {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  staffRole: "NONE" | "REVIEWER" | "ADMIN";
  protrackTier: "FREE" | "PRO";
  disabledAt: Date | null;
  company: { name: string } | null;
};

export function userResult(u: UserRow): SearchResult {
  const name = [u.firstName, u.lastName].filter(Boolean).join(" ");
  const access = [
    u.staffRole === "ADMIN" ? "Admin" : u.staffRole === "REVIEWER" ? "Reviewer" : null,
    u.company?.name ?? null,
    u.protrackTier === "PRO" ? "ProTrack Pro" : null,
  ].filter(Boolean);
  return {
    id: u.id,
    title: name || u.email,
    meta: [name ? u.email : null, ...access].filter(Boolean).join(" · "),
    href: `/admin/users/${u.id}`,
    tag: u.disabledAt ? { label: "Suspended", tone: "critical" } : undefined,
  };
}

export type CompanyRow = { id: string; name: string; certBalance: number; contactEmail: string | null };

export function companyResult(c: CompanyRow): SearchResult {
  return {
    id: c.id,
    title: c.name,
    meta: [`${c.certBalance} ${c.certBalance === 1 ? "certificate" : "certificates"} left`, c.contactEmail]
      .filter(Boolean)
      .join(" · "),
    href: `/admin/companies/${c.id}`,
    tag: c.certBalance <= 0 ? { label: "No certificates", tone: "critical" } : undefined,
  };
}

export type CertificateRow = {
  id: string;
  attendeeName: string;
  attendeeEmail: string;
  legacyCertNumber: string | null;
  issuedAt: Date;
  company: { name: string };
  course: { courseIdNumber: string } | null;
  event: { eventIdNumber: string | null } | null;
};

/**
 * Opens /admin/certificates searched by whatever found the row: the legacy
 * number when that is what was typed, else the attendee's email, so the page
 * shows this certificate with its Generate/Send controls.
 */
export function certificateResult(c: CertificateRow, q: string): SearchResult {
  const lookup = c.legacyCertNumber && c.legacyCertNumber.toLowerCase() === q.toLowerCase() ? q : c.attendeeEmail;
  const code = c.course?.courseIdNumber ?? c.event?.eventIdNumber ?? null;
  return {
    id: c.id,
    title: c.attendeeName,
    meta: [
      code,
      c.company.name,
      c.issuedAt.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }),
    ]
      .filter(Boolean)
      .join(" · "),
    href: `/admin/certificates?${new URLSearchParams({ q: lookup })}`,
  };
}

export type CourseRow = {
  id: string;
  courseIdNumber: string;
  expiresAt: Date;
  retiredAt: Date | null;
  companyId: string;
  company: { name: string };
  application: { courseTitle: string | null };
};

export function courseResult(c: CourseRow, now: Date): SearchResult {
  return {
    id: c.id,
    title: c.application.courseTitle ?? "Untitled course",
    meta: `${c.courseIdNumber} · ${c.company.name}`,
    href: `/admin/companies/${c.companyId}?tab=courses`,
    tag: c.retiredAt
      ? { label: "Retired", tone: "low" }
      : c.expiresAt <= now
        ? { label: "Expired", tone: "high" }
        : undefined,
  };
}

/** Drops empty groups and keeps the fixed People, Companies, Certificates, Courses order. */
export function groupResults(groups: Partial<Record<SearchGroupKey, SearchResult[]>>): SearchGroup[] {
  return (Object.keys(SEARCH_GROUP_LABEL) as SearchGroupKey[])
    .map((key) => ({ key, label: SEARCH_GROUP_LABEL[key], results: groups[key] ?? [] }))
    .filter((g) => g.results.length > 0);
}
