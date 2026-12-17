import Link from "next/link";
import { ConsolePageHeader as PageHeader } from "@/components/console/console-shell";
import { requireStaff } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";

const PAGE_SIZE = 25;

/** Narrow an untyped `details` value to a non-empty string, else undefined. */
function str(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

export default async function AdminAuditPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  await requireStaff("ADMIN");
  const { page } = await searchParams;
  const pageNum = Math.max(1, Number(page ?? "1") || 1);

  const [total, entries] = await Promise.all([
    prisma.adminAuditLog.count(),
    prisma.adminAuditLog.findMany({
      orderBy: { createdAt: "desc" },
      skip: (pageNum - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true, action: true, summary: true, createdAt: true, details: true,
        actor: { select: { email: true } },
        target: { select: { id: true, email: true } },
      },
    }),
  ]);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="page-wide">
      <PageHeader title="Audit Log" subtitle={`${total} admin action${total === 1 ? "" : "s"}`} />
      <section className="panel" aria-label="Admin actions" style={{ padding: 0, overflow: "hidden" }}>
        {entries.length === 0 ? (
          <p className="empty-state" style={{ padding: 24 }}>
            <strong>No admin actions recorded yet.</strong> Account changes, balance adjustments, attempt resets and
            other admin actions will be listed here as they happen.
          </p>
        ) : (
          <div className="table-scroll">
            <table className="data-table wide">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Actor</th>
                  <th>Action</th>
                  <th>Target</th>
                  <th>Summary</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((e) => {
                  const details =
                    e.details && typeof e.details === "object" && !Array.isArray(e.details)
                      ? (e.details as Record<string, unknown>)
                      : undefined;
                  const targetEmail = e.target?.email ?? details?.email;
                  // Company-scoped actions (rename, balance adjustment) carry no
                  // target user. Link the company instead of rendering a dash.
                  const companyId = str(details?.companyId);
                  const companyName = str(details?.companyName) ?? str(details?.newName);
                  return (
                    <tr key={e.id}>
                      <td style={{ whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
                        {e.createdAt.toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" })}
                      </td>
                      <td>{e.actor.email}</td>
                      <td>
                        <span className="tag">{e.action}</span>
                      </td>
                      <td>
                        {e.target ? (
                          <Link href={`/admin/users/${e.target.id}`} className="text-link">
                            {e.target.email}
                          </Link>
                        ) : companyId ? (
                          <Link href={`/admin/companies/${companyId}`} className="text-link">
                            {companyName ?? "Company"}
                          </Link>
                        ) : typeof targetEmail === "string" ? (
                          targetEmail
                        ) : (
                          <span className="field-hint">None</span>
                        )}
                      </td>
                      <td>{e.summary}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {totalPages > 1 ? (
        <div className="pager">
          <span>
            Page {pageNum} of {totalPages}
          </span>
          <div className="row-actions">
            {pageNum > 1 ? (
              <Link className="btn" href={`/admin/audit?page=${pageNum - 1}`}>
                Previous
              </Link>
            ) : null}
            {pageNum < totalPages ? (
              <Link className="btn" href={`/admin/audit?page=${pageNum + 1}`}>
                Next
              </Link>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
