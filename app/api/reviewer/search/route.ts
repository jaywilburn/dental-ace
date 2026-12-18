import { NextResponse } from "next/server";
import { requireStaff } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { SEARCH_PER_GROUP, searchQuerySchema, type SearchGroup } from "@/lib/admin/search-rules";
import {
  applicationResult,
  applicationSearchWhere,
  eventResult,
  eventSearchWhere,
} from "@/lib/reviewer/queue-rules";

export const runtime = "nodejs";

/*
  Reviewer search behind the top-bar box (components/console/console-search.tsx).
  GET ?q= finds pending and decided applications and events by course or event
  title, company name, or Course / Event ID. Staff only (REVIEWER or ADMIN);
  drafts never show, since reviewers only see submitted work.
*/

export async function GET(request: Request) {
  await requireStaff("REVIEWER");
  const parsed = searchQuerySchema.safeParse({ q: new URL(request.url).searchParams.get("q") ?? undefined });
  if (!parsed.success) {
    return NextResponse.json({ error: "Type at least 2 characters" }, { status: 400 });
  }
  const { q } = parsed.data;

  const [apps, events] = await Promise.all([
    prisma.courseApplication.findMany({
      where: applicationSearchWhere(q),
      orderBy: { submittedAt: "desc" },
      take: SEARCH_PER_GROUP,
      select: {
        id: true,
        courseTitle: true,
        status: true,
        company: { select: { name: true } },
        accreditedCourse: { select: { courseIdNumber: true } },
      },
    }),
    prisma.event.findMany({
      where: eventSearchWhere(q),
      orderBy: { submittedAt: "desc" },
      take: SEARCH_PER_GROUP,
      select: { id: true, name: true, eventIdNumber: true, status: true, company: { select: { name: true } } },
    }),
  ]);

  const groups: SearchGroup[] = [
    { key: "applications", label: "Course applications", results: apps.map(applicationResult) },
    { key: "events", label: "Events", results: events.map(eventResult) },
  ].filter((g) => g.results.length > 0);

  return NextResponse.json({ q, groups });
}
