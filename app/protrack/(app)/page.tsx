import Link from "next/link";
import { ConsolePageHeader } from "@/components/console/console-shell";
import { NextStepsList } from "@/components/protrack/next-steps-list";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { licenseTypeLong, stateName } from "@/lib/protrack/reference";
import {
  computeRequirementProgress,
  formatHours,
  monthsUntil,
  parseCategories,
  recentCertificates,
} from "@/lib/protrack/progress";
import { categoryTag, nextSteps } from "@/lib/protrack/next-steps-rules";
import { PRO_PLANS } from "@/lib/billing/pro-plans";

/*
  ProTrack CE Dashboard. Progress toward the licensee's primary-state CE
  requirement from their certificates, then "Your next steps"
  (lib/protrack/next-steps-rules.ts), category cards and recent certificates.
  Design: the Juice ProTrack direction, app/portal-ui.css (.pui-protrack).
*/

const dateFmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });

/** "$7/mo or $67/yr" from the plan catalog, whole dollars without ".00". */
function proPriceLabel(): string {
  const dollars = (cents: number) => `$${Number.isInteger(cents / 100) ? cents / 100 : (cents / 100).toFixed(2)}`;
  return `${dollars(PRO_PLANS.pro_monthly.amountCents)}/mo or ${dollars(PRO_PLANS.pro_annual.amountCents)}/yr`;
}

function UploadIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="17 8 12 3 7 8" />
      <line x1="12" y1="3" x2="12" y2="15" />
    </svg>
  );
}

function HeaderActions({ isFree }: { isFree: boolean }) {
  return (
    <div className="header-actions">
      {isFree ? (
        <Link href="/protrack/upgrade?gate=pro" className="secondary-btn">
          Upgrade to Pro
        </Link>
      ) : null}
      <Link href="/protrack/upload" className="primary-btn">
        <UploadIcon />
        <span>Upload certificate</span>
      </Link>
    </div>
  );
}

function EmptyPanel({ title, body, href, label }: { title: string; body: string; href: string; label: string }) {
  return (
    <section className="panel">
      <p className="empty-state">
        <strong>{title}</strong> {body}{" "}
        <Link href={href} className="text-link">
          {label}
        </Link>
      </p>
    </section>
  );
}

export default async function ProtrackDashboard() {
  const user = await requireUser();
  const isFree = user.protrackTier !== "PRO";

  const account = await prisma.user.findUnique({
    where: { id: user.id },
    select: {
      licenses: {
        where: { isPrimary: true },
        take: 1,
        select: { state: true, licenseType: true, licenseNumber: true, renewalDate: true },
      },
      certificates: {
        orderBy: { completedAt: "desc" },
        // Cap the result set so a long-lived account can't force an unbounded
        // fetch; the progress math sums every returned cert, so the cap sits
        // well above any realistic per-account total.
        take: 1000,
        select: {
          id: true, courseTitle: true, provider: true, source: true, category: true,
          hours: true, deliveryFormat: true, completedAt: true, verificationStatus: true,
        },
      },
    },
  });

  const primary = account?.licenses[0];
  if (!account || !primary) {
    return (
      <div className="page-wide">
        <ConsolePageHeader title="CE Dashboard" action={<HeaderActions isFree={isFree} />} />
        <EmptyPanel
          title="No license on file."
          body="Add your license to start tracking continuing education against your state's requirements."
          href="/protrack/states"
          label="Browse state requirements"
        />
      </div>
    );
  }

  const requirement = await prisma.stateRequirement.findUnique({
    where: { state_licenseType: { state: primary.state, licenseType: primary.licenseType } },
  });

  const subtitle = `${stateName(primary.state)} · ${licenseTypeLong(primary.licenseType)} · Renews ${dateFmt.format(primary.renewalDate)}`;

  if (!requirement) {
    return (
      <div className="page-wide">
        <ConsolePageHeader title="CE Dashboard" subtitle={subtitle} action={<HeaderActions isFree={isFree} />} />
        <EmptyPanel
          title={`No CE requirements on file for ${stateName(primary.state)} yet.`}
          body="We have not loaded the requirements for this license type and state. Your uploaded certificates are still saved."
          href="/protrack/certificates"
          label="View my certificates"
        />
      </div>
    );
  }

  const progress = computeRequirementProgress(
    { totalHours: Number(requirement.totalHours), categories: parseCategories(requirement.categories) },
    account.certificates.map((c) => ({ category: c.category, hours: Number(c.hours), deliveryFormat: c.deliveryFormat })),
  );
  const monthsLeft = monthsUntil(new Date(), primary.renewalDate);
  const isComplete = progress.status === "complete";
  const cycleStart = primary.renewalDate.getFullYear() - Math.round(requirement.cycleMonths / 12);
  const pending = account.certificates.filter((c) => c.verificationStatus === "PENDING");
  const steps = nextSteps({
    progress,
    stateName: stateName(primary.state),
    renewalDate: primary.renewalDate,
    pending: {
      count: pending.length,
      first: pending[0]
        ? { courseTitle: pending[0].courseTitle, hours: Number(pending[0].hours), completedAt: pending[0].completedAt }
        : undefined,
    },
    isFree,
    proPriceLabel: proPriceLabel(),
  });
  const recent = recentCertificates(account.certificates);

  return (
    <div className="page-wide">
      <ConsolePageHeader title="CE Dashboard" subtitle={subtitle} action={<HeaderActions isFree={isFree} />} />

      {requirement.status === "PROVISIONAL" ? (
        <p className="banner banner-warn">
          These requirements are provisional and pending confirmation from the {stateName(primary.state)} board.
          ProTrack tracks your hours; it does not certify compliance.
        </p>
      ) : null}

      <section className="panel hero-panel" aria-labelledby="progress-heading">
        <div className="hero-top">
          <div className="hero-summary">
            <span className="hero-kicker" id="progress-heading">
              {cycleStart} to {primary.renewalDate.getFullYear()} renewal cycle
            </span>
            <div className="hero-headline">
              <span className="hero-big-num">{formatHours(progress.totalCompleted)}</span>
              <span className="hero-big-unit">of {formatHours(progress.totalRequired)} required hours completed</span>
            </div>
          </div>
          <dl className="hero-stats">
            <div className="hero-stat">
              <dt className="hero-stat-label">Completed</dt>
              <dd className="hero-stat-value">{formatHours(progress.totalCompleted)} hrs</dd>
            </div>
            <div className="hero-stat">
              <dt className="hero-stat-label">Remaining</dt>
              <dd className="hero-stat-value">{formatHours(progress.remaining)} hrs</dd>
            </div>
            <div className="hero-stat">
              <dt className="hero-stat-label">Time left</dt>
              <dd className="hero-stat-value">
                {monthsLeft} {monthsLeft === 1 ? "mo" : "mos"}
              </dd>
            </div>
          </dl>
        </div>
        <div className="progress-block">
          <div
            className="hero-track"
            role="progressbar"
            aria-valuenow={progress.pct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Overall CE progress"
          >
            <div className={isComplete ? "hero-fill is-done" : "hero-fill"} style={{ width: `${progress.pct}%` }} />
          </div>
          <div className="progress-meta">
            <span>
              {isComplete
                ? `You have met your ${stateName(primary.state)} requirement for this cycle.`
                : `${formatHours(progress.remaining)} more hours needed by ${dateFmt.format(primary.renewalDate)}.`}
            </span>
            <span className="hero-pct">{progress.pct}% complete</span>
          </div>
        </div>
      </section>

      <section className="panel" aria-labelledby="next-steps-heading">
        <h2 className="panel-heading" id="next-steps-heading">Your next steps</h2>
        {steps.length === 0 ? (
          <p className="empty-state">
            <strong>You are all set.</strong> Your requirement is met and every certificate is verified.
          </p>
        ) : (
          <NextStepsList steps={steps} />
        )}
      </section>

      {progress.categories.length > 0 ? (
        <section className="panel" aria-labelledby="categories-heading">
          <div className="panel-heading-row">
            <h2 className="panel-heading" id="categories-heading">Category requirements</h2>
            <Link href="/protrack/states" className="panel-link">
              View {stateName(primary.state)} rules
            </Link>
          </div>
          <div className="category-grid">
            {progress.categories.map((c) => {
              const tag = categoryTag(c);
              const pct = c.required > 0 ? Math.min(100, Math.round((c.earned / c.required) * 100)) : 100;
              return (
                <div key={c.name} className="category-card">
                  <div className="category-top">
                    <span className="category-name">{c.name}</span>
                    <span className={`status-pill ${tag.cls}`}>{tag.label}</span>
                  </div>
                  <div>
                    <div className="category-hours-row">
                      <span className="category-hours">
                        {formatHours(c.earned)}{" "}
                        <span className="category-hours-req">
                          / {formatHours(c.required)} {c.required === 1 ? "hr" : "hrs"}
                        </span>
                      </span>
                      <span className="category-pct">{pct}%</span>
                    </div>
                    <div className="mini-track" aria-hidden="true">
                      <span
                        className={`mini-fill ${tag.cls === "status-complete" ? "is-done" : tag.cls === "status-short" ? "is-warn" : ""}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      <section className="panel" aria-labelledby="recent-heading">
        <div className="panel-heading-row">
          <h2 className="panel-heading" id="recent-heading">Recent certificates</h2>
          {account.certificates.length > 0 ? (
            <Link href="/protrack/certificates" className="panel-link">
              View all {account.certificates.length}
            </Link>
          ) : null}
        </div>
        {recent.length === 0 ? (
          <p className="empty-state">
            No certificates yet. Upload one to start tracking, and certificates from DentalACE courses appear here
            automatically.
          </p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Course</th>
                  <th>Provider</th>
                  <th className="num">Hours</th>
                  <th>Completed</th>
                </tr>
              </thead>
              <tbody>
                {recent.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <span className="course-name">{c.courseTitle}</span>
                      {c.source === "ACE" ? (
                        <span className="auto-note">
                          <span className="auto-dot" aria-hidden="true" />
                          Added automatically from DentalACE
                        </span>
                      ) : null}
                    </td>
                    <td>{c.provider}</td>
                    <td className="num">{formatHours(Number(c.hours))}</td>
                    <td>{dateFmt.format(c.completedAt)}</td>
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
