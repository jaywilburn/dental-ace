import Link from "next/link";
import { notFound } from "next/navigation";
import { ComplianceStatus, VerificationStatus } from "@prisma/client";
import { ConsolePageHeader } from "@/components/console/console-shell";
import { ComplianceStatusPill, DeficiencyStatusPill } from "@/components/board/status-pills";
import { requireBoard } from "@/lib/board/scope";
import { prisma } from "@/lib/prisma";
import { getLicenseeDetail } from "@/lib/board/licensee/compliance";
import { deadlineInfo } from "@/lib/board/deficiency-rules";
import { formatHours, formatLabel } from "@/lib/protrack/progress";
import { licenseTypeLong, licenseTypeShort, stateName } from "@/lib/protrack/reference";

/*
  /board/licensees/[licenseNumber]: one licensee's record for the board, as
  tabs (?tab=requirements|history|deficiencies) under a summary strip.

  Scoped to board.state: a TX board user can never resolve a CA license even
  by guessing the number (getLicenseeDetail). Deficiencies are only those
  from this board's own audits.
*/

const TABS = ["requirements", "history", "deficiencies"] as const;
type Tab = (typeof TABS)[number];
const TAB_LABEL: Record<Tab, string> = {
  requirements: "Requirements",
  history: "CE history",
  deficiencies: "Deficiencies",
};

const VERIFICATION_META: Record<VerificationStatus, { label: string; cls: string }> = {
  AUTO: { label: "AADB", cls: "status-active" },
  ADA_CERP_ACCEPTED: { label: "ADA CERP", cls: "status-active" },
  AGD_PACE_ACCEPTED: { label: "AGD PACE", cls: "status-active" },
  ADMIN_VERIFIED: { label: "Verified", cls: "status-ok" },
  PENDING: { label: "Pending", cls: "status-muted" },
};

function fmt(d: Date): string {
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export default async function LicenseeDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ licenseNumber: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { board } = await requireBoard();
  const { licenseNumber: raw } = await params;
  const { tab: rawTab } = await searchParams;
  const licenseNumber = decodeURIComponent(raw);

  const detail = await getLicenseeDetail(board.state, licenseNumber);
  if (!detail) notFound();

  const [certs, deficiencies] = await Promise.all([
    // Full CE history (verified + unverified), newest first.
    prisma.ceCertificate.findMany({
      where: { licenseeId: detail.user.id },
      orderBy: { completedAt: "desc" },
      select: {
        id: true, courseTitle: true, provider: true, category: true, hours: true,
        deliveryFormat: true, completedAt: true, verificationStatus: true,
      },
    }),
    // Deficiencies recorded against this license from this board's audits.
    prisma.deficiency.findMany({
      where: { userLicenseId: detail.license.id, batch: { boardId: board.id } },
      orderBy: { createdAt: "desc" },
      select: {
        id: true, status: true, missingHours: true, missingCategories: true, deadlineAt: true,
        createdAt: true, noticesSentCount: true,
        batch: { select: { id: true, batchCode: true, name: true } },
      },
    }),
  ]);

  const openDeficiencies = deficiencies.filter((d) => d.status !== "RESOLVED").length;
  // Open on Deficiencies when there is an open one and no tab was asked for.
  const tab: Tab = (TABS as readonly string[]).includes(rawTab ?? "")
    ? (rawTab as Tab)
    : openDeficiencies > 0
      ? "deficiencies"
      : "requirements";

  const fullName = detail.user.firstName
    ? `${detail.user.firstName} ${detail.user.lastName ?? ""}`.trim()
    : detail.user.email;
  const progress = detail.progress;
  const base = `/board/licensees/${encodeURIComponent(detail.license.licenseNumber)}`;
  const now = new Date();
  const tabCount: Partial<Record<Tab, number>> = { history: certs.length, deficiencies: openDeficiencies };

  return (
    <div className="page-wide">
      <ConsolePageHeader
        title={fullName}
        subtitle={
          <span className="record-meta" style={{ marginTop: 0 }}>
            <span className="mono">{detail.license.licenseNumber}</span>
            <span>{licenseTypeLong(detail.license.licenseType)}</span>
            <span>{stateName(detail.license.state)}</span>
            <span>{detail.user.email}</span>
          </span>
        }
        action={
          <Link href="/board/licensees" className="btn">
            All licensees
          </Link>
        }
      />

      <div className="stat-strip cols-4">
        <div className="stat-tile">
          <span className="kpi-label">CE hours earned</span>
          <span className="kpi-value">{formatHours(progress.totalEarned)}</span>
          <span className="stat-note">of {formatHours(progress.totalRequired)} required</span>
        </div>
        <div className={detail.complianceStatus === ComplianceStatus.COMPLIANT ? "stat-tile" : "stat-tile is-high"}>
          <span className="kpi-label">Progress</span>
          <span className="kpi-value">{progress.pct}%</span>
          <span className="stat-note">
            {progress.remaining > 0 ? `${formatHours(progress.remaining)} hours to go` : "Requirement met"}
          </span>
        </div>
        <div className="stat-tile">
          <span className="kpi-label">Status</span>
          <span>
            <ComplianceStatusPill status={detail.complianceStatus} />
          </span>
          <span className="stat-note">
            {detail.verifiedCertCount} verified · {detail.unverifiedCertCount} pending verification
          </span>
        </div>
        <div className="stat-tile">
          <span className="kpi-label">License renewal</span>
          <span className="kpi-value">{fmt(detail.license.renewalDate)}</span>
          <span className="stat-note">{licenseTypeShort(detail.license.licenseType)}</span>
        </div>
      </div>

      <nav className="tabs" aria-label="Licensee sections">
        {TABS.map((t) => (
          <Link
            key={t}
            href={t === "requirements" ? `${base}?tab=requirements` : `${base}?tab=${t}`}
            className={t === tab ? "tab active" : "tab"}
            aria-current={t === tab ? "page" : undefined}
          >
            {TAB_LABEL[t]}
            {tabCount[t] ? <span className="nav-badge">{tabCount[t]}</span> : null}
          </Link>
        ))}
      </nav>

      {tab === "requirements" ? (
        <section className="panel" style={{ padding: 0, overflow: "hidden" }}>
          <div className="panel-heading-row" style={{ padding: "18px 24px 0" }}>
            <h2 className="panel-heading">
              {licenseTypeShort(detail.license.licenseType)} requirements in {stateName(detail.license.state)}
            </h2>
          </div>
          {progress.categories.length === 0 ? (
            <p className="empty-state" style={{ padding: "0 24px 24px" }}>
              No category requirements are on file for {licenseTypeShort(detail.license.licenseType)} in{" "}
              {stateName(detail.license.state)}, so only total hours are counted.
            </p>
          ) : (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Category</th>
                    <th>Format</th>
                    <th className="num">Earned</th>
                    <th className="num">Required</th>
                    <th>Progress</th>
                  </tr>
                </thead>
                <tbody>
                  {progress.categories.map((c) => {
                    const pct = c.required > 0 ? Math.min(100, Math.round((c.earned / c.required) * 100)) : 100;
                    return (
                      <tr key={c.name}>
                        <td className="company-name">{c.name}</td>
                        <td>{formatLabel(c.format)}</td>
                        <td className="num">{formatHours(c.earned)}</td>
                        <td className="num">{formatHours(c.required)}</td>
                        <td>
                          <span className="progress">
                            <span className="progress-track" aria-hidden="true">
                              <span
                                className={`progress-fill ${c.status === "complete" ? "is-done" : c.status === "in_progress" ? "is-partial" : ""}`}
                                style={{ width: `${pct}%` }}
                              />
                            </span>
                            <span className="progress-pct">{pct}%</span>
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}

      {tab === "history" ? (
        <section className="panel" style={{ padding: 0, overflow: "hidden" }}>
          {certs.length === 0 ? (
            <p className="empty-state" style={{ padding: 24 }}>
              No CE certificates uploaded yet.
            </p>
          ) : (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Completed</th>
                    <th>Course</th>
                    <th>Provider</th>
                    <th>Category</th>
                    <th className="num">Hours</th>
                    <th>Format</th>
                    <th>Verified by</th>
                  </tr>
                </thead>
                <tbody>
                  {certs.map((c) => {
                    const vm = VERIFICATION_META[c.verificationStatus];
                    return (
                      <tr key={c.id}>
                        <td>{fmt(c.completedAt)}</td>
                        <td className="company-name">{c.courseTitle}</td>
                        <td>{c.provider}</td>
                        <td>{c.category}</td>
                        <td className="num">{Number(c.hours).toFixed(1)}</td>
                        <td>{c.deliveryFormat ?? "Not given"}</td>
                        <td>
                          <span className={`status-pill ${vm.cls}`}>{vm.label}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}

      {tab === "deficiencies" ? (
        <section className="panel" style={{ padding: 0, overflow: "hidden" }}>
          {deficiencies.length === 0 ? (
            <p className="empty-state" style={{ padding: 24 }}>
              No deficiencies from your audits for this licensee.
            </p>
          ) : (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Audit</th>
                    <th>Status</th>
                    <th className="num">Missing hours</th>
                    <th>Missing categories</th>
                    <th className="num">Notices sent</th>
                    <th>Deadline</th>
                    <th>Recorded</th>
                  </tr>
                </thead>
                <tbody>
                  {deficiencies.map((d) => {
                    const missingCats = Array.isArray(d.missingCategories) ? (d.missingCategories as string[]) : [];
                    const deadline = deadlineInfo(d.deadlineAt, d.status, now);
                    return (
                      <tr key={d.id}>
                        <td className="batch-code">
                          <Link href={`/board/audits/${d.batch.id}`}>{d.batch.batchCode}</Link>
                        </td>
                        <td>
                          <DeficiencyStatusPill status={d.status} />
                        </td>
                        <td className="num">{Number(d.missingHours).toFixed(1)}</td>
                        <td>{missingCats.length === 0 ? "None" : missingCats.join(", ")}</td>
                        <td className="num">{d.noticesSentCount}</td>
                        <td>
                          {deadline.tone && deadline.tone !== "low" ? (
                            <span className={`tag tag-${deadline.tone}`}>{deadline.label}</span>
                          ) : (
                            deadline.label
                          )}
                        </td>
                        <td>{fmt(d.createdAt)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}
    </div>
  );
}
