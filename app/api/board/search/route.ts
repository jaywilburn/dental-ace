import { NextResponse } from "next/server";
import { requireBoard } from "@/lib/board/scope";
import { prisma } from "@/lib/prisma";
import { SEARCH_PER_GROUP, searchQuerySchema, type SearchGroup } from "@/lib/admin/search-rules";
import { auditResult, auditSearchWhere, licenseeResult, licenseeSearchWhere } from "@/lib/board/search-rules";
import { licenseTypeShort } from "@/lib/protrack/reference";

export const runtime = "nodejs";

/*
  Verify board search behind the top-bar box (components/console/console-search.tsx).
  GET ?q= returns up to SEARCH_PER_GROUP licensees and audits. Scoped by
  requireBoard(): licensees in the board's state only, audits of this board
  only, so a board can never see another state's people.
*/

export async function GET(request: Request) {
  const { board } = await requireBoard();
  const parsed = searchQuerySchema.safeParse({ q: new URL(request.url).searchParams.get("q") ?? undefined });
  if (!parsed.success) {
    return NextResponse.json({ error: "Type at least 2 characters" }, { status: 400 });
  }
  const { q } = parsed.data;

  const [licenses, audits] = await Promise.all([
    prisma.userLicense.findMany({
      where: licenseeSearchWhere(q, board.state),
      orderBy: { licenseNumber: "asc" },
      take: SEARCH_PER_GROUP,
      select: {
        id: true,
        licenseNumber: true,
        licenseType: true,
        user: { select: { firstName: true, lastName: true, email: true } },
        _count: {
          select: {
            deficiencies: { where: { status: { in: ["PENDING", "ESCALATED"] }, batch: { boardId: board.id } } },
          },
        },
      },
    }),
    prisma.auditBatch.findMany({
      where: auditSearchWhere(q, board.id),
      orderBy: { createdAt: "desc" },
      take: SEARCH_PER_GROUP,
      select: {
        id: true, batchCode: true, name: true, status: true,
        selectedCount: true, deficientCount: true, createdAt: true,
      },
    }),
  ]);

  const groups: SearchGroup[] = [
    {
      key: "licensees",
      label: "Licensees",
      results: licenses.map((l) =>
        licenseeResult({ ...l, openDeficiencies: l._count.deficiencies }, licenseTypeShort),
      ),
    },
    { key: "audits", label: "Audits", results: audits.map(auditResult) },
  ].filter((g) => g.results.length > 0);

  return NextResponse.json({ q, groups });
}
