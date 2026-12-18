import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ComplianceStatus } from "@prisma/client";
import { ConsolePageHeader } from "@/components/console/console-shell";
import { BatchStatusPill, COMPLIANCE_LABEL, ComplianceStatusPill } from "@/components/board/status-pills";
import { requireBoard } from "@/lib/board/scope";
import { prisma } from "@/lib/prisma";
import { licenseTypeShort } from "@/lib/protrack/reference";

/*
  /board/audits/[batchId]: one audit's results. Summary tiles, then every
  selected licensee with their hours and compliance, filterable by status
  (?status=). "Send notices" counts only deficiencies still waiting for their
  first notice, the same rule as /board/notices/send (lib/board/notices/send.ts).
*/

const STATUS_ORDER: ComplianceStatus[] = ["DEFICIENT", "NO_UPLOAD", "IN_PROGRESS", "COMPLIANT"];

function isStatus(v: string | undefined): v is ComplianceStatus {
  return (STATUS_ORDER as string[]).includes(v ?? "");
}

export default async function AuditBatchPage({
  params,
  searchParams,
}: {
  params: Promise<{ batchId: string }>;
  searchParams: Promise<{ status?: string }>;
}) {
  const { board } = await requireBoard();
  const { batchId } = await params;
  const { status: raw } = await searchParams;
  const filter = isStatus(raw?.toUpperCase()) ? (raw!.toUpperCase() as ComplianceStatus) : null;

  // The id is a UUID column; a malformed one (a typo, a truncated link) makes
  // Prisma throw instead of reaching notFound(). Send it to the 404 instead.
  if (!z.guid().safeParse(batchId).success) notFound();

  const batch = await prisma.auditBatch.findFirst({
    where: { id: batchId, boardId: board.id },
    select: {
      id: true, batchCode: true, name: true, samplePercent: true, licenseType: true, renewalCycle: true,
      selectedCount: true, deficientCount: true, status: true, createdAt: true,
      initiatedBy: { select: { firstName: true, lastName: true, email: true } },
    },
  });
  if (!batch) notFound();

  const [selections, needsNotice] = await Promise.all([
    prisma.auditSelection.findMany({
      where: { batchId: batch.id },
      orderBy: [{ complianceStatus: "asc" }, { createdAt: "asc" }],
      select: {
        id: true, ceHoursCompleted: true, ceHoursRequired: true, complianceStatus: true,
        userLicense: {
          select: {
            licenseNumber: true, licenseType: true,
            user: { select: { firstName: true, lastName: true, email: true } },
          },
        },
      },
    }),
    prisma.deficiency.count({
      where: { batchId: batch.id, status: "PENDING", notices: { none: { noticeType: "INITIAL" } } },
    }),
  ]);

  const byStatus = new Map<ComplianceStatus, number>();
  for (const s of selections) byStatus.set(s.complianceStatus, (byStatus.get(s.complianceStatus) ?? 0) + 1);
  const compliantCount = byStatus.get("COMPLIANT") ?? 0;
  const compliancePct = selections.length === 0 ? 0 : Math.round((compliantCount / selections.length) * 100);
  const shown = filter ? selections.filter((s) => s.complianceStatus === filter) : selections;

  const initiatedByLabel = batch.initiatedBy.firstName
    ? `${batch.initiatedBy.firstName} ${batch.initiatedBy.lastName ?? ""}`.trim()
    : batch.initiatedBy.email;
  const runOn = batch.createdAt.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

  return (
    <div className="page-wide">
      <ConsolePageHeader
        title={batch.name}
        subtitle={
          <span className="record-meta" style={{ marginTop: 0 }}>
            <span className="mono">{batch.batchCode}</span>
            <span>{batch.samplePercent}% sample</span>
            <span>{batch.licenseType ? licenseTypeShort(batch.licenseType) : "All license types"}</span>
            <span>Cycle {batch.renewalCycle}</span>
            <span>
              Run {runOn} by {initiatedByLabel}
            </span>
            <BatchStatusPill status={batch.status} />
          </span>
        }
        action={
          <span className="row-actions">
            <a href={`/board/audits/${batch.id}/export`} className="btn">
              Download PDF
            </a>
            {needsNotice > 0 ? (
              <Link href={`/board/notices/send?batch=${batch.id}`} className="primary-btn">
                Send notices ({needsNotice})
              </Link>
            ) : null}
          </span>
        }
      />

      <div className="stat-strip cols-4">
        <div className="stat-tile">
          <span className="kpi-label">Selected</span>
          <span className="kpi-value">{batch.selectedCount}</span>
          <span className="stat-note">Licensees in this sample</span>
        </div>
        <div className="stat-tile">
          <span className="kpi-label">Compliant</span>
          <span className="kpi-value">{compliantCount}</span>
          <span className="stat-note">{compliancePct}% of the sample</span>
        </div>
        <div className={batch.deficientCount > 0 ? "stat-tile is-critical" : "stat-tile"}>
          <span className="kpi-label">Deficient</span>
          <span className="kpi-value">{batch.deficientCount}</span>
          <span className="stat-note">
            {batch.deficientCount === 0
              ? "None"
              : needsNotice > 0
                ? `${needsNotice} still waiting for a notice`
                : "All have been sent a notice"}
          </span>
        </div>
        <div className="stat-tile">
          <span className="kpi-label">Not yet complete</span>
          <span className="kpi-value">{(byStatus.get("IN_PROGRESS") ?? 0) + (byStatus.get("NO_UPLOAD") ?? 0)}</span>
          <span className="stat-note">
            {byStatus.get("IN_PROGRESS") ?? 0} in progress · {byStatus.get("NO_UPLOAD") ?? 0} no upload
          </span>
        </div>
      </div>

      <nav className="filter-chips" aria-label="Filter licensees in this audit">
        <Link
          href={`/board/audits/${batch.id}`}
          className={filter === null ? "filter-chip active" : "filter-chip"}
          aria-current={filter === null ? "page" : undefined}
        >
          All <span className="filter-chip-count">{selections.length}</span>
        </Link>
        {STATUS_ORDER.map((s) => (
          <Link
            key={s}
            href={`/board/audits/${batch.id}?status=${s}`}
            className={filter === s ? "filter-chip active" : "filter-chip"}
            aria-current={filter === s ? "page" : undefined}
          >
            {COMPLIANCE_LABEL[s]} <span className="filter-chip-count">{byStatus.get(s) ?? 0}</span>
          </Link>
        ))}
      </nav>

      <section className="panel" style={{ padding: 0, overflow: "hidden" }}>
        {shown.length === 0 ? (
          <p className="empty-state" style={{ padding: 24 }}>
            {selections.length === 0 ? "No licensees were selected in this audit." : "No licensees match this filter."}
          </p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>License</th>
                  <th>Name</th>
                  <th>Type</th>
                  <th className="num">Hours completed</th>
                  <th className="num">Hours required</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((s) => {
                  const u = s.userLicense.user;
                  const name = u.firstName ? `${u.firstName} ${u.lastName ?? ""}`.trim() : u.email;
                  return (
                    <tr key={s.id}>
                      <td className="batch-code">
                        <Link href={`/board/licensees/${encodeURIComponent(s.userLicense.licenseNumber)}`}>
                          {s.userLicense.licenseNumber}
                        </Link>
                      </td>
                      <td className="company-name">{name}</td>
                      <td>{licenseTypeShort(s.userLicense.licenseType)}</td>
                      <td className="num">{Number(s.ceHoursCompleted).toFixed(1)}</td>
                      <td className="num">{Number(s.ceHoursRequired).toFixed(1)}</td>
                      <td>
                        <ComplianceStatusPill status={s.complianceStatus} />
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
