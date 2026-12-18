import Link from "next/link";
import { ConsolePageHeader as PageHeader } from "@/components/console/console-shell";
import { AttentionList } from "@/components/console/attention-list";
import { TrainingVideoCta } from "@/components/company/training-video-cta";
import { requireDentalAce } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { ONBOARDING_SCHEDULER_URL } from "@/lib/onboarding";
import { txnLabel, txnQuantityText } from "@/lib/billing/transaction-labels";
import { loadCompanyAttention } from "@/lib/company/attention";
import { dismissOnboarding } from "./actions";

/*
  Provider (company) dashboard, from the Juice company-dashboard direction:
  onboarding banner, a "Needs attention" inbox (lib/company/attention-rules.ts),
  four balance and course numbers that each open their page, and the latest
  billing transactions. Styles: app/portal-ui.css.
*/

const money = (cents: number) =>
  `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default async function CompanyDashboard({
  searchParams,
}: {
  searchParams: Promise<{ just?: string }>;
}) {
  const { just } = await searchParams;
  const user = await requireDentalAce();
  if (!user.companyId) {
    return (
      <PageHeader
        title="Company Dashboard"
        subtitle="No company is linked to your account. Contact AADB at info@dentalace.org."
      />
    );
  }

  const company = await prisma.company.findUnique({
    where: { id: user.companyId },
    select: {
      name: true,
      applicationCredits: true,
      certBalance: true,
      certAlertThreshold: true,
      totalCertsIssued: true,
      onboardingDismissedAt: true,
    },
  });
  if (!company) {
    return <PageHeader title="Company Dashboard" subtitle="Company record not found. Contact AADB." />;
  }

  const [activeCount, pendingCount, recentTxns, attention] = await Promise.all([
    // Retired courses (lib/admin/course-retire.ts) are not this company's offerings.
    prisma.accreditedCourse.count({ where: { companyId: user.companyId, retiredAt: null } }),
    prisma.courseApplication.count({ where: { companyId: user.companyId, status: "PENDING" } }),
    prisma.billingTransaction.findMany({
      where: { companyId: user.companyId },
      orderBy: { createdAt: "desc" },
      take: 6,
      select: { id: true, type: true, quantity: true, amountCents: true, createdAt: true },
    }),
    loadCompanyAttention(user.companyId, company),
  ]);

  const kpis = [
    { label: "Application credits", value: company.applicationCredits, href: "/company/buy/credits" },
    { label: "Certificates left", value: company.certBalance, href: "/company/buy/certs" },
    { label: "Certificates issued", value: company.totalCertsIssued, href: "/company/certificates" },
    { label: "Active courses", value: activeCount, href: "/company/courses" },
  ];

  return (
    <div className="page-wide">
      <PageHeader
        title="Company Dashboard"
        subtitle={
          <>
            <span className="cell-strong">{company.name}</span> · {activeCount}{" "}
            {activeCount === 1 ? "active course" : "active courses"}
            {pendingCount > 0 ? `, ${pendingCount} waiting for review` : ""}
          </>
        }
        action={
          <div className="header-actions">
            <TrainingVideoCta look="console" />
            <Link href="/company/applications/new" className="btn btn-primary">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
              New application
            </Link>
          </div>
        }
      />

      {just === "registered" ? (
        <div className="banner banner-ok">
          Welcome, {company.name} is registered with DentalACE. Buy application credits to submit your first
          course for accreditation.{" "}
          <Link href="/company/buy/credits" className="text-link">
            Buy application credits
          </Link>
        </div>
      ) : null}

      {company.onboardingDismissedAt === null ? (
        <div className="onboarding-banner">
          <div className="banner-copy">
            <p className="banner-title">Schedule your onboarding call with the AADB team</p>
            <p className="banner-desc">Book a short walkthrough and we will help you get set up on the platform.</p>
          </div>
          <div className="banner-actions">
            <a href={ONBOARDING_SCHEDULER_URL} target="_blank" rel="noopener noreferrer" className="btn btn-primary">
              Schedule call
            </a>
            <form action={dismissOnboarding}>
              <button type="submit" className="filter-reset-btn">
                Dismiss
              </button>
            </form>
          </div>
        </div>
      ) : null}

      <section className="panel" aria-labelledby="needs-attention-heading">
        <h2 className="panel-heading" id="needs-attention-heading">
          Needs attention
        </h2>
        <AttentionList
          items={attention}
          empty={
            <>
              <strong>All clear.</strong> Your attendee links are working and nothing is waiting on you.
            </>
          }
        />
      </section>

      <section className="kpi-row kpi-row-4" aria-label="Balances and courses" style={{ marginTop: 18 }}>
        {kpis.map((k) => (
          <Link key={k.label} href={k.href} className="kpi-tile">
            <span className="kpi-label">{k.label}</span>
            <span className="kpi-value">{k.value.toLocaleString("en-US")}</span>
          </Link>
        ))}
      </section>

      <section className="panel" aria-labelledby="recent-activity-heading">
        <div className="panel-heading-row">
          <h2 className="panel-heading" id="recent-activity-heading">
            Recent activity
          </h2>
          <Link href="/company/billing" className="panel-link">
            Billing history
          </Link>
        </div>
        {recentTxns.length === 0 ? (
          <p className="empty-state">
            No transactions yet. Buy application credits or a certificate bundle to get started.
          </p>
        ) : (
          <ul className="activity-list">
            {recentTxns.map((txn) => (
              <li key={txn.id} className="activity-row">
                <span className="activity-text">
                  <span className="activity-actor">{txnLabel(txn.type)}</span>{" "}
                  {txnQuantityText(txn.type, txn.quantity)}
                </span>
                <span className="activity-meta">
                  {txn.amountCents > 0 ? <span className="activity-amount">{money(txn.amountCents)}</span> : null}
                  <span className="activity-time">
                    {txn.createdAt.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
