import type { LicenseType, Prisma } from "@prisma/client";
import type { SearchResult } from "@/lib/admin/search-rules";

/*
  Verify board search (pure): filters and result shaping for
  app/api/board/search/route.ts. Every filter takes the board's state or id,
  so a Texas board can never find a California license. Query validation is
  shared with admin search (searchQuerySchema in lib/admin/search-rules.ts).
*/

/** Licenses in the board's state matched by license number, name or email ("jane smith" too). */
export function licenseeSearchWhere(q: string, state: string): Prisma.UserLicenseWhereInput {
  const parts = q.split(" ");
  const or: Prisma.UserLicenseWhereInput[] = [
    { licenseNumber: { contains: q, mode: "insensitive" } },
    { user: { firstName: { contains: q, mode: "insensitive" } } },
    { user: { lastName: { contains: q, mode: "insensitive" } } },
    { user: { email: { contains: q, mode: "insensitive" } } },
  ];
  if (parts.length >= 2) {
    or.push({
      user: {
        AND: [
          { firstName: { contains: parts[0], mode: "insensitive" } },
          { lastName: { contains: parts.slice(1).join(" "), mode: "insensitive" } },
        ],
      },
    });
  }
  return { state, OR: or };
}

export function auditSearchWhere(q: string, boardId: string): Prisma.AuditBatchWhereInput {
  return {
    boardId,
    OR: [{ batchCode: { contains: q, mode: "insensitive" } }, { name: { contains: q, mode: "insensitive" } }],
  };
}

export type LicenseeRow = {
  id: string;
  licenseNumber: string;
  licenseType: LicenseType;
  user: { firstName: string | null; lastName: string | null; email: string };
  /** Open (pending or escalated) deficiencies for this license. */
  openDeficiencies: number;
};

export function licenseeResult(l: LicenseeRow, typeLabel: (t: LicenseType) => string): SearchResult {
  const name = [l.user.firstName, l.user.lastName].filter(Boolean).join(" ");
  return {
    id: l.id,
    title: name || l.user.email,
    meta: [typeLabel(l.licenseType), l.licenseNumber, name ? l.user.email : null].filter(Boolean).join(" · "),
    href: `/board/licensees/${encodeURIComponent(l.licenseNumber)}`,
    tag:
      l.openDeficiencies > 0
        ? { label: `${l.openDeficiencies} open ${l.openDeficiencies === 1 ? "deficiency" : "deficiencies"}`, tone: "critical" }
        : undefined,
  };
}

export type AuditRow = {
  id: string;
  batchCode: string;
  name: string;
  status: "ACTIVE" | "CLOSED";
  selectedCount: number;
  deficientCount: number;
  createdAt: Date;
};

export function auditResult(a: AuditRow): SearchResult {
  return {
    id: a.id,
    title: a.name,
    meta: [
      a.batchCode,
      `${a.selectedCount} selected`,
      `${a.deficientCount} deficient`,
      a.createdAt.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }),
    ].join(" · "),
    href: `/board/audits/${a.id}`,
    tag: a.status === "ACTIVE" ? { label: "Active", tone: "high" } : undefined,
  };
}
