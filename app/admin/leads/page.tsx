import Link from "next/link";
import { ConsolePageHeader } from "@/components/console/console-shell";
import { requireStaff } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import type { MarketingLeadSource } from "@prisma/client";
import { SPAM_REASON_LABEL, SPAM_REASONS, type SpamReason } from "@/lib/leads/spam";

/*
  Admin view of marketing leads captured from the pre-launch VerifyIQ and Verify
  contact forms (lib/leads/actions.ts). Read-only, newest-first. ADMIN-guarded;
  RLS (sql-migrations/0016) is the floor, this guard is the app-layer gate.

  Two views, switched by the chips under the header: Leads (genuine, the ones
  that were emailed) and Spam (caught by lib/leads/spam.ts, saved but never
  emailed), each spam row tagged with the reason it was caught.

  Full width (the .page-wide marker lifts the main column's max width). Each
  lead is one scannable line with a one-line message preview; clicking it opens
  the full message below with a reply link. Native <details>, so no client JS.
*/

const PAGE_SIZE = 100;

const SOURCE_LABEL: Record<MarketingLeadSource, string> = {
  VERIFYIQ: "VerifyIQ",
  VERIFY: "Verify",
};

function formatDate(d: Date): string {
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function formatDateTime(d: Date): string {
  return d.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
}

function reasonLabel(reason: string | null): string {
  return reason && (SPAM_REASONS as readonly string[]).includes(reason)
    ? SPAM_REASON_LABEL[reason as SpamReason]
    : "Spam";
}

export default async function AdminLeadsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  await requireStaff("ADMIN");
  const { view } = await searchParams;
  const spamView = view === "spam";

  const [total, spamTotal, leads] = await Promise.all([
    prisma.marketingLead.count({ where: { isSpam: false } }),
    prisma.marketingLead.count({ where: { isSpam: true } }),
    prisma.marketingLead.findMany({
      where: { isSpam: spamView },
      orderBy: { createdAt: "desc" },
      take: PAGE_SIZE,
      select: {
        id: true,
        source: true,
        contactName: true,
        title: true,
        organization: true,
        email: true,
        message: true,
        spamReason: true,
        createdAt: true,
      },
    }),
  ]);

  return (
    <div className="page-wide">
      <ConsolePageHeader
        title="Marketing Leads"
        subtitle={`${total} lead${total === 1 ? "" : "s"} from VerifyIQ and Verify contact forms. Click a lead to read the full message.`}
      />
      <nav className="filter-chips" aria-label="Lead views">
        {(
          [
            { href: "/admin/leads", label: "Leads", count: total, current: !spamView },
            { href: "/admin/leads?view=spam", label: "Spam", count: spamTotal, current: spamView },
          ] as const
        ).map((t) => (
          <Link
            key={t.href}
            href={t.href}
            className={t.current ? "filter-chip active" : "filter-chip"}
            aria-current={t.current ? "page" : undefined}
          >
            {t.label}
            <span className="filter-chip-count">{t.count}</span>
          </Link>
        ))}
      </nav>
      {spamView ? (
        <p className="field-hint" style={{ marginBottom: 12 }}>
          Caught by the contact-form spam checks. These were saved but never emailed.
        </p>
      ) : null}
      <section className="panel" style={{ padding: 0, overflow: "hidden" }}>
        {leads.length === 0 ? (
          <p className="empty-state" style={{ padding: 24 }}>
            {spamView
              ? "No spam caught."
              : "No leads yet. Submissions from the VerifyIQ and Verify contact forms will show here."}
          </p>
        ) : (
          <div className="lead-table">
            <div className="lead-head" aria-hidden="true">
              <span>Received</span>
              <span>Source</span>
              <span>From</span>
              <span>Organization</span>
              <span>Email</span>
              <span>Message</span>
              <span />
            </div>
            {leads.map((lead) => (
              <details key={lead.id} className="lead-item">
                <summary className="lead-row">
                  <span className="lead-date" title={formatDateTime(lead.createdAt)}>
                    {formatDate(lead.createdAt)}
                  </span>
                  <span>
                    <span className="tag tag-medium">{SOURCE_LABEL[lead.source]}</span>
                  </span>
                  <span className="lead-from">
                    <span className="lead-name">{lead.contactName}</span>
                    {lead.title ? <span className="lead-sub">{lead.title}</span> : null}
                  </span>
                  <span className="lead-cell">{lead.organization}</span>
                  <span className="lead-cell lead-email">{lead.email}</span>
                  <span className="lead-preview">
                    {spamView ? (
                      <>
                        <span className="tag tag-high">{reasonLabel(lead.spamReason)}</span>{" "}
                      </>
                    ) : null}
                    {lead.message?.trim() || "No message"}
                  </span>
                  <span className="finding-chevron" aria-hidden="true">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="9 18 15 12 9 6" />
                    </svg>
                  </span>
                </summary>
                <div className="lead-detail">
                  <div className="lead-detail-meta">
                    <span>
                      <span className="field-label">From</span>
                      {lead.contactName}
                      {lead.title ? `, ${lead.title}` : ""}
                    </span>
                    <span>
                      <span className="field-label">Organization</span>
                      {lead.organization}
                    </span>
                    <span>
                      <span className="field-label">Email</span>
                      {lead.email}
                    </span>
                    <span>
                      <span className="field-label">Received</span>
                      {formatDateTime(lead.createdAt)}
                    </span>
                    {spamView ? (
                      <span>
                        <span className="field-label">Caught for</span>
                        {reasonLabel(lead.spamReason)}
                      </span>
                    ) : null}
                  </div>
                  {lead.message ? (
                    <p className="lead-message">{lead.message}</p>
                  ) : (
                    <p className="field-hint">No message was left with this lead.</p>
                  )}
                  <div>
                    <a href={`mailto:${lead.email}`} className="btn btn-primary">
                      Reply by email
                    </a>
                  </div>
                </div>
              </details>
            ))}
          </div>
        )}
      </section>
      {(spamView ? spamTotal : total) > PAGE_SIZE ? (
        <p className="field-hint" style={{ marginTop: 12 }}>
          Showing the {PAGE_SIZE} most recent of {spamView ? spamTotal : total}.
        </p>
      ) : null}
    </div>
  );
}
