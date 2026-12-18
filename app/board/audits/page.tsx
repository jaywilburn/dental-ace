import Link from "next/link";
import type { BatchStatus } from "@prisma/client";
import { ConsolePageHeader } from "@/components/console/console-shell";
import { BatchStatusPill } from "@/components/board/status-pills";
import { requireBoard } from "@/lib/board/scope";
import { prisma } from "@/lib/prisma";
import { licenseTypeShort } from "@/lib/protrack/reference";

/*
  /board/audits: every audit run for this board, newest first, filterable by
  status (?status=ACTIVE|CLOSED). Full width; each row opens the batch.
*/

const FILTERS: { key: "ALL" | BatchStatus; label: string }[] = [
  { key: "ALL", label: "All" },
  { key: "ACTIVE", label: "Active" },
  { key: "CLOSED", label: "Closed" },
];

export default async function AuditsHistoryPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { board } = await requireBoard();
  const { status: raw } = await searchParams;
  const filter = FILTERS.find((f) => f.key === raw?.toUpperCase())?.key ?? "ALL";

  const [batches, counts] = await Promise.all([
    prisma.auditBatch.findMany({
      where: { boardId: board.id, ...(filter === "ALL" ? {} : { status: filter }) },
      orderBy: { createdAt: "desc" },
      select: {
        id: true, batchCode: true, name: true, samplePercent: true, licenseType: true,
        renewalCycle: true, selectedCount: true, deficientCount: true, status: true, createdAt: true,
      },
    }),
    prisma.auditBatch.groupBy({ by: ["status"], where: { boardId: board.id }, _count: { _all: true } }),
  ]);
  const countFor = (key: (typeof FILTERS)[number]["key"]) =>
    key === "ALL"
      ? counts.reduce((n, c) => n + c._count._all, 0)
      : (counts.find((c) => c.status === key)?._count._all ?? 0);

  return (
    <div className="page-wide">
      <ConsolePageHeader
        title="Audit history"
        subtitle="Every audit run for your board, with sample size and outcome."
        action={
          <Link href="/board/audits/new" className="primary-btn">
            Run audit
          </Link>
        }
      />

      <nav className="filter-chips" aria-label="Filter audits">
        {FILTERS.map((f) => (
          <Link
            key={f.key}
            href={f.key === "ALL" ? "/board/audits" : `/board/audits?status=${f.key}`}
            className={f.key === filter ? "filter-chip active" : "filter-chip"}
            aria-current={f.key === filter ? "page" : undefined}
          >
            {f.label}
            <span className="filter-chip-count">{countFor(f.key)}</span>
          </Link>
        ))}
      </nav>

      <section className="panel" style={{ padding: 0, overflow: "hidden" }}>
        {batches.length === 0 ? (
          <p className="empty-state" style={{ padding: 24 }}>
            {filter === "ALL" ? (
              <>
                <strong>No audits yet.</strong> Run your first audit to check CE compliance for a random sample of
                in-state licensees.{" "}
                <Link href="/board/audits/new" className="text-link">
                  Run audit
                </Link>
              </>
            ) : (
              "No audits match this filter."
            )}
          </p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Batch</th>
                  <th>Name</th>
                  <th>License type</th>
                  <th>Cycle</th>
                  <th className="num">Sample</th>
                  <th className="num">Selected</th>
                  <th className="num">Deficient</th>
                  <th>Run</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {batches.map((b) => (
                  <tr key={b.id}>
                    <td className="batch-code">
                      <Link href={`/board/audits/${b.id}`}>{b.batchCode}</Link>
                    </td>
                    <td className="company-name">
                      <Link href={`/board/audits/${b.id}`}>{b.name}</Link>
                    </td>
                    <td>{b.licenseType ? licenseTypeShort(b.licenseType) : "All"}</td>
                    <td>{b.renewalCycle}</td>
                    <td className="num">{b.samplePercent}%</td>
                    <td className="num">{b.selectedCount}</td>
                    <td className="num">{b.deficientCount}</td>
                    <td>{b.createdAt.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</td>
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
