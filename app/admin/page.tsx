import Link from "next/link";
import { AdminPageHeader } from "@/components/admin/admin-shell";
import { requireStaff } from "@/lib/auth/session";
import { loadAdminAttention } from "@/lib/admin/attention";
import { loadDashboardStats } from "@/lib/admin/dashboard-stats";
import { barHeights, relativeTime } from "@/lib/admin/dashboard-stats-rules";
import type { AttentionItem } from "@/lib/admin/attention-rules";
import { certBalanceState } from "@/lib/admin/company-tabs";

/*
  AADB admin dashboard. Leads with "Needs attention" (lib/admin/attention.ts,
  ordered by lib/admin/attention-rules.ts): every row is one sentence and one
  action, and rows that involve several companies expand to list them. Below
  it: platform numbers (each opens the page behind it), certificates per
  month, the busiest providers, and the latest admin actions from the audit
  log. Design: app/admin/admin.css.
*/

const BAR_MAX_PX = 150;
const ROW_DELAY_MS = 250;
const ROW_STAGGER_MS = 45;

function Chevron() {
  return (
    <span className="finding-chevron" aria-hidden="true">
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        <polyline points="9 18 15 12 9 6" />
      </svg>
    </span>
  );
}

function FindingRowContent({ item }: { item: AttentionItem }) {
  return (
    <>
      <span className={`severity-badge sev-${item.severity}`}>
        <span className="severity-diamond" />
        {item.severity}
      </span>
      <span className="finding-copy">
        <span className="finding-title">{item.title}</span>
        {item.detail ? <span className="finding-desc">{item.detail}</span> : null}
      </span>
      <Link href={item.href} className={`action-btn btn-${item.severity}`}>
        {item.actionLabel}
      </Link>
      <Chevron />
    </>
  );
}

function Finding({ item, index }: { item: AttentionItem; index: number }) {
  const style = { animationDelay: `${ROW_DELAY_MS + index * ROW_STAGGER_MS}ms` };
  if (item.chips?.length) {
    // Native <details>: expands with no client JS; the action link inside the
    // summary still navigates.
    return (
      <details className="finding-item" style={style}>
        <summary className="finding-row is-expandable">
          <FindingRowContent item={item} />
        </summary>
        <div className="finding-details">
          <ul className="company-chip-list">
            {item.chips.map((c) => (
              <li key={c.key}>
                <Link href={c.href} className="company-chip">
                  {c.label} <span className="company-chip-meta">{c.meta}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </details>
    );
  }
  return (
    <div className="finding-item" style={style}>
      <div className="finding-row">
        <FindingRowContent item={item} />
      </div>
    </div>
  );
}

function CertsLeft({ left, threshold }: { left: number; threshold: number }) {
  const state = certBalanceState(left, threshold);
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
      {state === "empty" ? <span className="tag tag-critical">None left</span> : null}
      {state === "low" ? <span className="tag tag-high">Low</span> : null}
      {left.toLocaleString("en-US")}
    </span>
  );
}

export default async function AdminDashboard() {
  await requireStaff("ADMIN");
  const now = new Date();
  const [attention, stats] = await Promise.all([loadAdminAttention(), loadDashboardStats(now)]);
  const { numbers, months, topCompanies, activity } = stats;
  const heights = barHeights(months.map((m) => m.count), BAR_MAX_PX);

  const kpis = [
    { label: "Companies", value: numbers.companies, href: "/admin/companies" },
    { label: "Certificates issued", value: numbers.certsIssued, href: "/admin/certificates" },
    { label: "Pending review", value: numbers.pendingReview, href: "/reviewer" },
    { label: "Low certificate balance", value: numbers.lowBalance, href: "/admin/companies?filter=low" },
    { label: "ProTrack Pro subscribers", value: numbers.proSubscribers, href: "/admin/protrack-pro" },
    { label: "Users", value: numbers.users, href: "/admin/users" },
  ];

  return (
    <div className="page-wide">
      <AdminPageHeader
        title="Dashboard"
        subtitle={`DentalACE One platform operations for ${now.toLocaleDateString("en-US", {
          weekday: "long",
          month: "long",
          day: "numeric",
          timeZone: "America/Chicago",
        })}.`}
      />

      <section className="panel" aria-labelledby="needs-attention-heading">
        <h2 className="panel-heading" id="needs-attention-heading">Needs attention</h2>
        {attention.length === 0 ? (
          <p className="empty-state">
            <strong>All clear.</strong> No blocked links, missing quizzes, locked attendees or waiting requests.
          </p>
        ) : (
          <div className="finding-list">
            {attention.map((item, i) => (
              <Finding key={item.key} item={item} index={i} />
            ))}
          </div>
        )}
      </section>

      <section className="kpi-row" aria-label="Platform totals" style={{ marginTop: 18 }}>
        {kpis.map((k) => (
          <Link key={k.label} href={k.href} className="kpi-tile">
            <span className="kpi-label">{k.label}</span>
            <span className="kpi-value">{k.value.toLocaleString("en-US")}</span>
          </Link>
        ))}
      </section>

      <section className="panel" aria-label="Certificates and top companies" style={{ marginTop: 18 }}>
        <div className="wide-grid">
          <div className="chart-wrap">
            <h2 className="panel-heading">Certificates issued</h2>
            <div className="chart-plot" role="img" aria-label={months.map((m) => `${m.label}: ${m.count}`).join(", ")}>
              {months.map((m, i) => (
                <div key={m.month} className="bar-col">
                  <span className="bar-val">{m.count.toLocaleString("en-US")}</span>
                  <div className="bar-rect" style={{ height: heights[i], animationDelay: `${i * 60}ms` }} />
                </div>
              ))}
            </div>
            <div className="chart-months" aria-hidden="true">
              {months.map((m) => (
                <span key={m.month} className="chart-month">{m.label}</span>
              ))}
            </div>
          </div>

          <div>
            <h2 className="panel-heading">Top companies by certificates</h2>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Company</th>
                    <th className="num">Certificates</th>
                    <th className="num">Users</th>
                    <th className="num">Certificates left</th>
                  </tr>
                </thead>
                <tbody>
                  {topCompanies.map((c) => (
                    <tr key={c.id}>
                      <td className="company-name">
                        <Link href={`/admin/companies/${c.id}`}>{c.name}</Link>
                      </td>
                      <td className="num">{c.certs.toLocaleString("en-US")}</td>
                      <td className="num">{c.users.toLocaleString("en-US")}</td>
                      <td className="num">
                        <CertsLeft left={c.certsLeft} threshold={c.certAlertThreshold} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      <section className="panel" aria-labelledby="recent-activity-heading">
        <div className="panel-heading-row">
          <h2 className="panel-heading" id="recent-activity-heading">Recent activity</h2>
          <Link href="/admin/audit" className="panel-link">Full audit log</Link>
        </div>
        {activity.length === 0 ? (
          <p className="empty-state">No admin actions recorded yet.</p>
        ) : (
          <div className="activity-list">
            {activity.map((a) => (
              <div key={a.id} className="activity-row">
                <span className="activity-text">
                  <span className="activity-actor">{a.actor}</span> {a.summary}
                </span>
                <time className="activity-time" dateTime={a.createdAt.toISOString()}>
                  {relativeTime(a.createdAt, now)}
                </time>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
