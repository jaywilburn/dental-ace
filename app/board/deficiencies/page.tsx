import Link from "next/link";
import { ConsolePageHeader } from "@/components/console/console-shell";
import { DeficiencyStatusPill } from "@/components/board/status-pills";
import { requireBoard } from "@/lib/board/scope";
import { prisma } from "@/lib/prisma";
import { licenseTypeShort } from "@/lib/protrack/reference";
import {
  DEFICIENCY_FILTERS,
  DEFICIENCY_FILTER_LABEL,
  deadlineInfo,
  deficiencyWhere,
  parseDeficiencyFilter,
} from "@/lib/board/deficiency-rules";

/*
  /board/deficiencies: every deficiency across this board's audits.

  ?status= PENDING (default) | OVERDUE | DUE_SOON | ESCALATED | RESOLVED | ALL.
  Overdue and due-soon use the same rules as the overview inbox
  (lib/board/deficiency-rules.ts). The deadline column says how long is left
  or how late it is. No paging yet; add it once a board has 100+ open rows.
*/

export default async function DeficienciesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { board } = await requireBoard();
  const { status: raw } = await searchParams;
  const filter = parseDeficiencyFilter(raw);
  const now = new Date();

  const [deficiencies, ...counts] = await Promise.all([
    prisma.deficiency.findMany({
      where: deficiencyWhere(board.id, filter, now),
      orderBy: [{ deadlineAt: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }],
      select: {
        id: true, missingHours: true, missingCategories: true, noticesSentCount: true,
        deadlineAt: true, status: true, createdAt: true,
        batch: { select: { id: true, batchCode: true } },
        userLicense: {
          select: {
            licenseNumber: true, licenseType: true,
            user: { select: { firstName: true, lastName: true, email: true } },
          },
        },
      },
    }),
    ...DEFICIENCY_FILTERS.map((f) => prisma.deficiency.count({ where: deficiencyWhere(board.id, f, now) })),
  ]);

  return (
    <div className="page-wide">
      <ConsolePageHeader
        title="Deficiencies"
        subtitle="Licensees from your audits who are missing CE hours, with their response deadline."
      />

      <nav className="filter-chips" aria-label="Filter deficiencies">
        {DEFICIENCY_FILTERS.map((f, i) => (
          <Link
            key={f}
            href={`/board/deficiencies?status=${f}`}
            className={f === filter ? "filter-chip active" : "filter-chip"}
            aria-current={f === filter ? "page" : undefined}
          >
            {DEFICIENCY_FILTER_LABEL[f]}
            <span className="filter-chip-count">{counts[i]}</span>
          </Link>
        ))}
      </nav>

      <section className="panel" style={{ padding: 0, overflow: "hidden" }}>
        {deficiencies.length === 0 ? (
          <p className="empty-state" style={{ padding: 24 }}>
            {filter === "PENDING" ? (
              <>
                <strong>No pending deficiencies.</strong> Deficiencies appear here when an audit finds a licensee
                short on CE hours.
              </>
            ) : (
              "No deficiencies match this filter."
            )}
          </p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>License</th>
                  <th>Name</th>
                  <th>Type</th>
                  <th>Audit</th>
                  <th className="num">Missing hours</th>
                  <th>Missing categories</th>
                  <th className="num">Notices sent</th>
                  <th>Deadline</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {deficiencies.map((d) => {
                  const u = d.userLicense.user;
                  const name = u.firstName ? `${u.firstName} ${u.lastName ?? ""}`.trim() : u.email;
                  const missingCats = Array.isArray(d.missingCategories) ? (d.missingCategories as string[]) : [];
                  const deadline = deadlineInfo(d.deadlineAt, d.status, now);
                  return (
                    <tr key={d.id}>
                      <td className="batch-code">
                        <Link href={`/board/licensees/${encodeURIComponent(d.userLicense.licenseNumber)}`}>
                          {d.userLicense.licenseNumber}
                        </Link>
                      </td>
                      <td className="company-name">{name}</td>
                      <td>{licenseTypeShort(d.userLicense.licenseType)}</td>
                      <td className="batch-code">
                        <Link href={`/board/audits/${d.batch.id}`}>{d.batch.batchCode}</Link>
                      </td>
                      <td className="num">{Number(d.missingHours).toFixed(1)}</td>
                      <td>{missingCats.length === 0 ? "None" : missingCats.join(", ")}</td>
                      <td className="num">{d.noticesSentCount}</td>
                      <td>
                        {deadline.tone ? (
                          <span
                            className={`tag ${deadline.tone === "low" ? "" : `tag-${deadline.tone}`}`}
                            title={d.deadlineAt?.toLocaleDateString("en-US", { dateStyle: "medium" })}
                          >
                            {deadline.label}
                          </span>
                        ) : (
                          <span title={d.deadlineAt?.toLocaleDateString("en-US", { dateStyle: "medium" })}>
                            {deadline.label}
                          </span>
                        )}
                      </td>
                      <td>
                        <DeficiencyStatusPill status={d.status} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
