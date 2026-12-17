import { NextResponse } from "next/server";
import { requireStaff } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { certificateSearchWhere } from "@/lib/certificates/regenerate-rules";
import {
  SEARCH_PER_GROUP,
  certificateResult,
  companyResult,
  courseResult,
  groupResults,
  searchQuerySchema,
  userResult,
  userSearchWhere,
} from "@/lib/admin/search-rules";

export const runtime = "nodejs";

/*
  Admin global search behind the top-bar box (components/console/console-search.tsx).
  GET ?q= returns up to SEARCH_PER_GROUP results each for people, companies,
  certificates and courses, grouped and linked by lib/admin/search-rules.ts.

  Certificates reuse the /admin/certificates filter (passed, not superseded).
  Courses are standalone ones that are still current (not replaced by a
  renewal); retired and expired courses are included and tagged, because an
  admin looking one up usually needs to see that it is closed.
*/

export async function GET(request: Request) {
  await requireStaff("ADMIN");
  const parsed = searchQuerySchema.safeParse({ q: new URL(request.url).searchParams.get("q") ?? undefined });
  if (!parsed.success) {
    return NextResponse.json({ error: "Type at least 2 characters" }, { status: 400 });
  }
  const { q } = parsed.data;
  const certWhere = certificateSearchWhere(q);

  const [users, companies, certificates, courses] = await Promise.all([
    prisma.user.findMany({
      where: userSearchWhere(q),
      orderBy: { createdAt: "desc" },
      take: SEARCH_PER_GROUP,
      select: {
        id: true, email: true, firstName: true, lastName: true, staffRole: true,
        protrackTier: true, disabledAt: true, company: { select: { name: true } },
      },
    }),
    prisma.company.findMany({
      where: { name: { contains: q, mode: "insensitive" } },
      orderBy: { name: "asc" },
      take: SEARCH_PER_GROUP,
      select: { id: true, name: true, certBalance: true, contactEmail: true },
    }),
    certWhere
      ? prisma.issuedCertificate.findMany({
          where: certWhere,
          orderBy: { issuedAt: "desc" },
          take: SEARCH_PER_GROUP,
          select: {
            id: true, attendeeName: true, attendeeEmail: true, legacyCertNumber: true, issuedAt: true,
            company: { select: { name: true } },
            course: { select: { courseIdNumber: true } },
            event: { select: { eventIdNumber: true } },
          },
        })
      : Promise.resolve([]),
    prisma.accreditedCourse.findMany({
      where: {
        eventId: null,
        supersededAt: null,
        OR: [
          { courseIdNumber: { contains: q, mode: "insensitive" } },
          { application: { courseTitle: { contains: q, mode: "insensitive" } } },
        ],
      },
      orderBy: { approvedAt: "desc" },
      take: SEARCH_PER_GROUP,
      select: {
        id: true, courseIdNumber: true, expiresAt: true, retiredAt: true, companyId: true,
        company: { select: { name: true } },
        application: { select: { courseTitle: true } },
      },
    }),
  ]);

  const now = new Date();
  return NextResponse.json({
    q,
    groups: groupResults({
      people: users.map(userResult),
      companies: companies.map(companyResult),
      certificates: certificates.map((c) => certificateResult(c, q)),
      courses: courses.map((c) => courseResult(c, now)),
    }),
  });
}
