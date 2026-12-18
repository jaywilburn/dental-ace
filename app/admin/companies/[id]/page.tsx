import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ConsolePageHeader } from "@/components/console/console-shell";
import { requireStaff } from "@/lib/auth/session";
import { loadCompanyRecord } from "@/lib/admin/company-record";
import { COMPANY_FEATURES, type CompanyFeature } from "@/lib/admin/company-feature-rules";
import {
  COMPANY_TAB_LABEL,
  certBalanceState,
  companyOkMessage,
  companyTabHref,
  resolveCompanyTab,
  visibleCompanyTabs,
  type CompanyTab,
} from "@/lib/admin/company-tabs";
import { OverviewTab } from "./_tabs/overview-tab";
import { CoursesTab } from "./_tabs/courses-tab";
import { EventsTab } from "./_tabs/events-tab";
import { BillingTab } from "./_tabs/billing-tab";
import { FEATURE_COPY, SettingsTab } from "./_tabs/settings-tab";

/*
  One provider company, as a tabbed record: Overview, Courses, Event surveys,
  Balances & billing, Settings. Tabs are plain links (?tab=), so the page stays
  a server component. Every form posts to the same server action as before;
  those redirect with ?ok=<code>, and lib/admin/company-tabs.ts maps the code
  back to the tab the admin acted on.
*/

function isCompanyFeature(v: string | undefined): v is CompanyFeature {
  return (COMPANY_FEATURES as readonly string[]).includes(v ?? "");
}

export default async function AdminCompanyDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string; feature?: string; tab?: string }>;
}) {
  await requireStaff("ADMIN");
  const { id } = await params;
  const { ok, error, feature, tab } = await searchParams;

  // The id is a UUID column; a malformed one (a typo, a truncated link) makes
  // Prisma throw instead of reaching notFound(). Send it to the 404 instead.
  if (!z.guid().safeParse(id).success) notFound();

  const record = await loadCompanyRecord(id);
  if (!record) notFound();
  const { company, courses, needsQuiz, eventsVisible, surveyEvents } = record;

  const active = resolveCompanyTab({ tab, ok }, eventsVisible);
  const balance = certBalanceState(company.certBalance, company.certAlertThreshold);
  const activeCourses = courses.filter((c) => !c.retired && !c.expired).length;
  const tabCount: Partial<Record<CompanyTab, number>> = {
    courses: activeCourses,
    events: surveyEvents.length,
  };
  const place = [company.city, company.state].filter(Boolean).join(", ");

  return (
    <>
      <ConsolePageHeader
        title={company.name}
        subtitle={
          <span className="record-meta" style={{ marginTop: 0 }}>
            <span>Provider company</span>
            {company.contactEmail ? <span>{company.contactEmail}</span> : null}
            {company.contactPhone ? <span>{company.contactPhone}</span> : null}
            {place ? <span>{place}</span> : null}
          </span>
        }
      />

      {ok ? (
        <p className="banner" role="status">
          {companyOkMessage(
            ok,
            ok === "feature" && isCompanyFeature(feature)
              ? { title: FEATURE_COPY[feature].title, on: company[feature] }
              : undefined,
          )}
        </p>
      ) : null}
      {error ? (
        <p className="banner banner-error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="stat-strip">
        <div className="stat-tile">
          <span className="kpi-label">Application credits</span>
          <span className="kpi-value">{company.applicationCredits.toLocaleString("en-US")}</span>
          <span className="stat-note">Never expire</span>
        </div>
        <div
          className={
            balance === "empty" ? "stat-tile is-critical" : balance === "low" ? "stat-tile is-high" : "stat-tile"
          }
        >
          <span className="kpi-label">Certificates left</span>
          <span className="kpi-value">{company.certBalance.toLocaleString("en-US")}</span>
          <span className="stat-note">
            {balance === "empty"
              ? "None left. Attendee links cannot issue certificates"
              : `Alert at ${company.certAlertThreshold.toLocaleString("en-US")} or fewer`}
          </span>
        </div>
        <div className="stat-tile">
          <span className="kpi-label">Certificates issued</span>
          <span className="kpi-value">{company.totalCertsIssued.toLocaleString("en-US")}</span>
          <span className="stat-note">
            {activeCourses} active course{activeCourses === 1 ? "" : "s"}
            {needsQuiz > 0 ? ` · ${needsQuiz} missing a quiz` : ""}
          </span>
        </div>
      </div>

      <nav className="tabs" aria-label="Company sections">
        {visibleCompanyTabs(eventsVisible).map((t) => (
          <Link
            key={t}
            href={companyTabHref(company.id, t)}
            className={t === active ? "tab active" : "tab"}
            aria-current={t === active ? "page" : undefined}
          >
            {COMPANY_TAB_LABEL[t]}
            {tabCount[t] ? <span className="nav-badge">{tabCount[t]}</span> : null}
          </Link>
        ))}
      </nav>

      {active === "overview" ? <OverviewTab record={record} /> : null}
      {active === "courses" ? <CoursesTab record={record} /> : null}
      {active === "events" ? <EventsTab record={record} /> : null}
      {active === "billing" ? <BillingTab record={record} /> : null}
      {active === "settings" ? <SettingsTab record={record} /> : null}
    </>
  );
}
