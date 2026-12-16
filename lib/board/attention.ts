import "server-only";
import { cache } from "react";
import { prisma } from "@/lib/prisma";
import type { NavCounts } from "@/lib/nav/portal-nav";
import { boardAttentionItems, type BoardAttentionItem, type LicenseeRef } from "@/lib/board/attention-rules";
import { deficiencyWhere } from "@/lib/board/deficiency-rules";

/*
  Loads the Verify overview's "Needs attention" list and the sidebar badges
  for one board. Every query is scoped to the board's own audit batches
  (batch.boardId), the same floor lib/board/scope.ts gives every /board page.

  "Overdue" is a deficiency marked ESCALATED or still PENDING past its
  deadline (the daily check may not have run yet). "Needs a notice" uses the
  send page's rule (lib/board/notices/send.ts): PENDING with no INITIAL
  notice, which is also when the response deadline gets set.
*/

const licenseeSelect = {
  id: true,
  userLicense: {
    select: { licenseNumber: true, user: { select: { firstName: true, lastName: true, email: true } } },
  },
} as const;

type LicenseeRow = {
  id: string;
  userLicense: {
    licenseNumber: string;
    user: { firstName: string | null; lastName: string | null; email: string };
  };
};

function toRef(d: LicenseeRow): LicenseeRef {
  const u = d.userLicense.user;
  return {
    deficiencyId: d.id,
    name: [u.firstName, u.lastName].filter(Boolean).join(" ") || u.email,
    licenseNumber: d.userLicense.licenseNumber,
  };
}

const needsNoticeWhere = (boardId: string) => ({
  status: "PENDING" as const,
  batch: { boardId },
  notices: { none: { noticeType: "INITIAL" as const } },
});

// cache(): the layout badges and the overview share one query per request.
const countOpenDeficiencies = cache((boardId: string) =>
  prisma.deficiency.count({ where: { status: { in: ["PENDING", "ESCALATED"] }, batch: { boardId } } }),
);
const countNeedsNotice = cache((boardId: string) => prisma.deficiency.count({ where: needsNoticeWhere(boardId) }));

export async function loadBoardAttention(boardId: string, now = new Date()): Promise<BoardAttentionItem[]> {
  const [overdue, dueSoon, unnoticed, active] = await Promise.all([
    prisma.deficiency.findMany({
      where: deficiencyWhere(boardId, "OVERDUE", now),
      orderBy: { deadlineAt: "asc" },
      select: licenseeSelect,
    }),
    prisma.deficiency.findMany({
      where: deficiencyWhere(boardId, "DUE_SOON", now),
      orderBy: { deadlineAt: "asc" },
      select: licenseeSelect,
    }),
    prisma.deficiency.groupBy({ by: ["batchId"], where: needsNoticeWhere(boardId), _count: { _all: true } }),
    prisma.auditBatch.findMany({
      where: { boardId, status: "ACTIVE" },
      orderBy: { createdAt: "desc" },
      select: { id: true, batchCode: true, name: true, selectedCount: true },
    }),
  ]);

  const unnoticedBatches = unnoticed.length
    ? await prisma.auditBatch.findMany({
        where: { id: { in: unnoticed.map((u) => u.batchId) }, boardId },
        orderBy: { createdAt: "desc" },
        select: { id: true, batchCode: true, name: true },
      })
    : [];
  const unnoticedCount = new Map(unnoticed.map((u) => [u.batchId, u._count._all]));

  return boardAttentionItems({
    overdue: overdue.map(toRef),
    dueSoon: dueSoon.map(toRef),
    needsNotice: unnoticedBatches.map((b) => ({ ...b, count: unnoticedCount.get(b.id) ?? 0 })),
    activeAudits: active.map((b) => ({ id: b.id, batchCode: b.batchCode, name: b.name, count: b.selectedCount })),
  });
}

export async function loadBoardNavCounts(boardId: string): Promise<NavCounts> {
  const [openDeficiencies, noticesToSend] = await Promise.all([
    countOpenDeficiencies(boardId),
    countNeedsNotice(boardId),
  ]);
  return { openDeficiencies, noticesToSend };
}

export { countOpenDeficiencies };
