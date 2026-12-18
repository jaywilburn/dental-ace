import Link from "next/link";
import { ConsolePageHeader } from "@/components/console/console-shell";
import { AttentionList } from "@/components/console/attention-list";
import { requireBoard } from "@/lib/board/scope";
import { prisma } from "@/lib/prisma";
import { countOpenDeficiencies, loadBoardAttention } from "@/lib/board/attention";
import { BatchStatusPill } from "@/components/board/status-pills";

/*
  Verify overview for one state board. Leads with "Needs attention"
  (lib/board/attention.ts, ordered by lib/board/attention-rules.ts), then the
  board's numbers (each opens the page behind it) and its recent audits.

  Licensee counts come from ProTrack licenses filtered by board.state; audit
  and deficiency counts from Verify's own tables, scoped to this board.
  Design: the Juice Verify direction, app/portal-ui.css (.pui-verify).
*/

function PlusIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <line x1="12" y1="5" x2="12" y2="19" />
      <line x1="5" y1="12" x2="19" y2="12" />
    </svg>
  );
}

export default async function BoardOverviewPage() {
  const { board } = await requireBoard();

  const [attention, licenseeCount, activeBatches, openDeficiencies, recentBatches, selectionAgg] = await Promise.all([
    loadBoardAttention(board.id),
    prisma.userLicense.count({ where: { state: board.state } }),
    prisma.auditBatch.count({ where: { boardId: board.id, status: "ACTIVE" } }),
    countOpenDeficiencies(board.id),
    prisma.auditBatch.findMany({
      where: { boardId: board.id },
      orderBy: { createdAt: "desc" },
      take: 6,
      select: { id: true, batchCode: true, name: true, createdAt: true, selectedCount: true, deficientCount: true, status: true },
    }),
    // Compliance rate: selections that came up compliant across this board's audits.
    prisma.auditSelection.groupBy({
      by: ["complianceStatus"],
      where: { batch: { boardId: board.id } },
      _count: { _all: true },
    }),
  ]);

  const audited = selectionAgg.reduce((acc, row) => acc + row._count._all, 0);
  const compliant = selectionAgg.find((r) => r.complianceStatus === "COMPLIANT")?._count._all ?? 0;
  const complianceRate = audited === 0 ? null : Math.round((compliant / audited) * 100);

  const kpis = [
    { label: "Licensees in state", value: licenseeCount.toLocaleString("en-US"), href: "/board/licensees" },
    { label: "Active audits", value: activeBatches.toLocaleString("en-US"), href: "/board/audits" },
    { label: "Open deficiencies", value: openDeficiencies.toLocaleString("en-US"), href: "/board/deficiencies" },
    { label: "Compliance rate", value: complianceRate === null ? "None yet" : `${complianceRate}%`, href: "/board/audits" },
  ];

  return (
    <div className="page-wide">
      <ConsolePageHeader
        title={board.name}
        subtitle="Continuing-education audits and licensee compliance for your state."
        action={
          <Link href="/board/audits/new" className="primary-btn">
            <PlusIcon />
            <span>Run audit</span>
          </Link>
        }
      />

      <section className="panel" aria-labelledby="needs-attention-heading">
        <h2 className="panel-heading" id="needs-attention-heading">Needs attention</h2>
        <AttentionList
          items={attention}
          empty={
            <>
              <strong>All clear.</strong> No overdue deficiencies, unsent notices or running audits.
            </>
          }
        />
      </section>

      <section className="kpi-row kpi-row-4" aria-label="Board totals" style={{ marginTop: 18 }}>
        {kpis.map((k) => (
          <Link key={k.label} href={k.href} className="kpi-tile">
            <span className="kpi-label">{k.label}</span>
            <span className="kpi-value">{k.value}</span>
          </Link>
        ))}
      </section>

      <section className="panel" aria-labelledby="recent-audits-heading" style={{ marginTop: 18 }}>
        <div className="panel-heading-row">
          <h2 className="panel-heading" id="recent-audits-heading">Recent audits</h2>
          <Link href="/board/audits" className="panel-link">
            View all audits
          </Link>
        </div>
        {recentBatches.length === 0 ? (
          <p className="empty-state">
            <strong>No audits yet.</strong> Run an audit to pick a random sample of licensees and check their CE
            compliance.{" "}
            <Link href="/board/audits/new" className="text-link">
              Run your first audit
            </Link>
          </p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Batch</th>
                  <th>Name</th>
                  <th>Run</th>
                  <th className="num">Selected</th>
                  <th className="num">Deficient</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {recentBatches.map((b) => (
                  <tr key={b.id}>
                    <td className="batch-code">
                      <Link href={`/board/audits/${b.id}`}>{b.batchCode}</Link>
                    </td>
                    <td className="company-name">
                      <Link href={`/board/audits/${b.id}`}>{b.name}</Link>
                    </td>
                    <td>{b.createdAt.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</td>
                    <td className="num">{b.selectedCount}</td>
                    <td className="num">{b.deficientCount}</td>
                    <td>
                      <BatchStatusPill status={b.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
