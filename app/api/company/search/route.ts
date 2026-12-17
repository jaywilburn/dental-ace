import { NextResponse } from "next/server";
import { requireDentalAce } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { buildCertWhere } from "@/lib/certificates/query";
import { SEARCH_PER_GROUP, searchQuerySchema, type SearchGroup } from "@/lib/admin/search-rules";
import {
  companyCertResult,
  companyCourseResult,
  companyCourseSearchWhere,
  companyEventResult,
  companyEventSearchWhere,
} from "@/lib/company/search-rules";

export const runtime = "nodejs";

/*
  Provider search behind the top-bar box (components/console/console-search.tsx).
  GET ?q= returns up to SEARCH_PER_GROUP courses, events and certificates, all
  scoped to the signed-in user's company (requireDentalAce). Certificates use
  buildCertWhere, so retired courses and superseded copies stay hidden exactly
  as in the Certificate Log.
*/

export async function GET(request: Request) {
  const user = await requireDentalAce();
  const companyId = user.companyId;
  if (!companyId) return NextResponse.json({ error: "No company" }, { status: 403 });

  const parsed = searchQuerySchema.safeParse({ q: new URL(request.url).searchParams.get("q") ?? undefined });
  if (!parsed.success) {
    return NextResponse.json({ error: "Type at least 2 characters" }, { status: 400 });
  }
  const { q } = parsed.data;

  const [courses, events, certs] = await Promise.all([
    prisma.accreditedCourse.findMany({
      where: companyCourseSearchWhere(q, companyId),
      orderBy: { approvedAt: "desc" },
      take: SEARCH_PER_GROUP,
      select: {
        id: true,
        applicationId: true,
        courseIdNumber: true,
        expiresAt: true,
        application: { select: { courseTitle: true } },
      },
    }),
    prisma.event.findMany({
      where: companyEventSearchWhere(q, companyId),
      orderBy: { createdAt: "desc" },
      take: SEARCH_PER_GROUP,
      select: { id: true, name: true, eventIdNumber: true, eventDate: true, status: true },
    }),
    prisma.issuedCertificate.findMany({
      where: buildCertWhere(companyId, q),
      orderBy: { issuedAt: "desc" },
      take: SEARCH_PER_GROUP,
      select: {
        id: true,
        attendeeName: true,
        attendeeEmail: true,
        issuedAt: true,
        course: { select: { courseIdNumber: true, application: { select: { courseTitle: true } } } },
        event: { select: { name: true } },
      },
    }),
  ]);

  const now = new Date();
  const groups: SearchGroup[] = [
    { key: "courses", label: "Courses", results: courses.map((c) => companyCourseResult(c, now)) },
    { key: "events", label: "Events", results: events.map(companyEventResult) },
    { key: "certificates", label: "Certificates", results: certs.map(companyCertResult) },
  ].filter((g) => g.results.length > 0);

  return NextResponse.json({ q, groups });
}
