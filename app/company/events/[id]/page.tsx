import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { ConsolePageHeader as PageHeader } from "@/components/console/console-shell";
import { requireDentalAce } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { reviseEvent } from "@/lib/company/resubmit-actions";
import { eventAssetUrls, eventAssetsReady } from "@/lib/events/event-assets";
import {
  sessionCourseInfoReadSchema,
  eventSessionApplicationReadSchema,
  eventOrgFields,
} from "@/lib/forms/event/schemas";
import {
  applicationDataReadSchema,
  type ApplicationDataRead,
} from "@/lib/forms/application/schemas";
import {
  courseInfoRows,
  organizationRows,
  creatorRows,
  presenterRows,
  sessionCourseInfoRows,
} from "@/lib/forms/application/detail-rows";
import {
  DetailRowsList,
  DetailSection,
  QuizPreviewCard,
} from "@/components/application-form/detail-section";
import { SessionQuestion } from "@/components/events/session-question";
import { SurveyEditor } from "@/components/events/survey-editor";
import { saveCompanyEventSurvey } from "@/lib/events/survey-actions";
import { parseStoredSurvey } from "@/lib/events/survey-schemas";
import { surveyResponseCounts } from "@/lib/events/survey-response-counts";
import { surveyCopySources } from "@/lib/events/survey-copy-sources";
import type { ApplicationStatus, EventType } from "@prisma/client";
import { Button } from "@/components/ui/button";

/*
  Company-facing event detail: everything a CE provider submitted for an event,
  readable after submission (drafts resume through the wizard). Tabbed via
  ?tab= links (server-rendered, no client JS): Event Details (summary + the
  event-level application), Courses (each session's course information), and
  Assets (attendee link, QR, approval letter, marketing logo once approved),
  and Survey (the optional attendee survey editor, only when the company has
  event surveys turned on; ?tab=survey falls back to Event Details otherwise).
  Viewing never touches credits; guarded by the DentalACE entitlement plus the
  company-ownership check in the query.
*/

const idSchema = z.string().uuid();

const TABS = ["details", "courses", "assets", "survey"] as const;
type Tab = (typeof TABS)[number];

const TAB_LABEL: Record<Tab, string> = {
  details: "Event Details",
  courses: "Courses",
  assets: "Assets",
  survey: "Survey",
};

const TYPE_LABEL: Record<EventType, string> = {
  FULL_EVENT_QUIZ: "Full attendance · sessions accredited as courses (not reused)",
  FULL_PER_COURSE: "Full attendance · courses reused (per-course accreditation)",
  SELECTIVE_INLINE: "Selective attendance · event only (sessions not reused)",
  SELECTIVE_PER_COURSE: "Selective attendance · courses reused (per-course accreditation)",
};

const STATUS_TAG: Record<ApplicationStatus, { label: string; className: string }> = {
  DRAFT: { label: "Draft", className: "tag" },
  PENDING: { label: "In review", className: "tag-pending" },
  APPROVED: { label: "Approved", className: "tag-approved" },
  REJECTED: { label: "Not approved", className: "tag-rejected" },
};

function fmtDate(d: Date | null): string | null {
  return d
    ? d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })
    : null;
}

export default async function CompanyEventDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const user = await requireDentalAce();
  const { id } = await params;
  const { tab: rawTab } = await searchParams;
  const requestedTab: Tab = (TABS as readonly string[]).includes(rawTab ?? "")
    ? (rawTab as Tab)
    : "details";

  const parsedId = idSchema.safeParse(id);
  if (!parsedId.success || !user.companyId) notFound();

  const event = await prisma.event.findFirst({
    where: { id: parsedId.data, companyId: user.companyId },
    include: {
      company: { select: { name: true, surveyEnabled: true } },
      sessions: {
        orderBy: { position: "asc" },
        include: {
          course: {
            select: {
              courseIdNumber: true,
              application: { select: { courseTitle: true, ceHours: true } },
            },
          },
        },
      },
      sessionApplications: {
        orderBy: { sessionPosition: "asc" },
        select: { id: true, sessionPosition: true, applicationData: true },
      },
    },
  });
  if (!event) notFound();
  // Drafts resume through the wizard, same as the list's Continue button.
  if (event.status === "DRAFT") redirect(`/company/events/new?eventId=${event.id}`);

  // The Survey tab exists only while the company has event surveys on.
  const tabs = TABS.filter((t) => t !== "survey" || event.company.surveyEnabled);
  const tab: Tab = tabs.includes(requestedTab) ? requestedTab : "details";
  const survey = tab === "survey" ? parseStoredSurvey(event.survey) : [];
  const [surveyCounts, surveySources] =
    tab === "survey"
      ? await Promise.all([
          surveyResponseCounts([event.id]),
          surveyCopySources(event.companyId, event.id),
        ])
      : [null, []];
  const surveyResponses = surveyCounts?.get(event.id) ?? 0;

  const data = (event.eventData as Record<string, unknown>) ?? {};
  const orgRows = organizationRows(eventOrgFields(event.eventData));
  const inlineSessions = event.sessions.filter((s) => s.courseId === null);
  const courseBackedSessions = event.sessions.filter((s) => s.courseId !== null);
  // Full-course model: event-only events whose sessions were submitted as full
  // course applications (FULL_EVENT_QUIZ, plus SELECTIVE_INLINE events from
  // before July 2026). Keyed on data shape, matching the reviewer page.
  const sessionApps = event.sessionApplications.map((a) => {
    // Event sessions carry a single MC question, so parse with the event read
    // schema (variable-length quiz); the shared read schema stays strict-5.
    const parsed = eventSessionApplicationReadSchema.safeParse(a.applicationData);
    return { id: a.id, position: a.sessionPosition ?? 0, parsed };
  });
  const showSessionApps = sessionApps.length > 0;

  // SELECTIVE_INLINE event-level application (Course Info + Creator +
  // Presenters, no quiz). Tolerant read; older events simply lack the key.
  const eventAppParsed = data.eventApplication
    ? applicationDataReadSchema.omit({ quiz: true }).safeParse(data.eventApplication)
    : null;
  const eventApp: ApplicationDataRead | null = eventAppParsed?.success
    ? { ...eventAppParsed.data, quiz: [] }
    : null;

  // eventAssetsReady is the single gate for exposing an event's assets; it
  // narrows eventIdNumber/approvedAt/expiresAt to non-null for the call below.
  const approvedAssets =
    tab === "assets" && eventAssetsReady(event)
      ? await eventAssetUrls({
          attendeeLinkToken: event.attendeeLinkToken,
          qrCodeUrl: event.qrCodeUrl,
          approvalLetterUrl: event.approvalLetterUrl,
          eventIdNumber: event.eventIdNumber,
          eventName: event.name,
          companyName: event.company.name,
          totalHours: event.totalHours ? Number(event.totalHours) : 0,
          approvedAt: event.approvedAt,
          expiresAt: event.expiresAt,
        })
      : null;

  const status = STATUS_TAG[event.status];

  return (
    <>
      <PageHeader
        title={event.name || "Event"}
        subtitle={[event.eventDate, event.eventType ? TYPE_LABEL[event.eventType] : null]
          .filter(Boolean)
          .join(" · ")}
        action={
          <Link href="/company/events" className="btn">
            Back to Events
          </Link>
        }
      />

      <nav className="tabs page-wide" aria-label="Event sections">
        {tabs.map((t) => (
          <Link
            key={t}
            href={`/company/events/${event.id}?tab=${t}`}
            aria-current={tab === t ? "page" : undefined}
            className={tab === t ? "tab active" : "tab"}
          >
            {TAB_LABEL[t]}
          </Link>
        ))}
      </nav>

      {tab === "details" ? (
        <div className="stack">
          <section className="panel" aria-labelledby="summary-heading">
            <div className="panel-heading-row">
              <h2 className="panel-heading" id="summary-heading">Summary</h2>
              <span className={status.className}>{status.label}</span>
            </div>
            <dl className="kv-list">
              <Row label="Event date" value={event.eventDate || "Not set"} />
              <Row label="Type" value={event.eventType ? TYPE_LABEL[event.eventType] : "Not chosen"} />
              <Row
                label="Total hours"
                value={event.totalHours ? Number(event.totalHours).toFixed(1) : "Not set"}
              />
              {event.eventIdNumber ? <Row label="Event ID" value={event.eventIdNumber} mono /> : null}
              {fmtDate(event.submittedAt) ? (
                <Row label="Submitted" value={fmtDate(event.submittedAt)!} />
              ) : null}
              {fmtDate(event.approvedAt) ? (
                <Row label="Approved" value={fmtDate(event.approvedAt)!} />
              ) : null}
              {fmtDate(event.expiresAt) ? <Row label="Expires" value={fmtDate(event.expiresAt)!} /> : null}
            </dl>
            {event.reviewerNotes ? (
              <div className={event.status === "REJECTED" ? "feedback-box is-rejected" : "feedback-box"}>
                <p className="feedback-title">
                  Reviewer feedback
                  {event.status === "PENDING" ? " (this event is back under review)" : ""}
                </p>
                <p className="feedback-body">{event.reviewerNotes}</p>
                {event.status === "REJECTED" ? (
                  <form action={reviseEvent} className="feedback-actions">
                    <input type="hidden" name="eventId" value={event.id} />
                    <Button type="submit" size="sm">
                      Revise and resubmit
                    </Button>
                    <span className="field-hint">
                      Your original credit still covers this, so no new credit is required.
                    </span>
                  </form>
                ) : null}
              </div>
            ) : null}
          </section>

          {/* Full org + contact, matching what the reviewer sees. */}
          {orgRows.length > 0 ? <DetailSection title="Organization & Contact" rows={orgRows} /> : null}

          {event.eventType === "SELECTIVE_INLINE" && eventApp ? (
            <>
              <DetailSection
                title="Course Information"
                rows={courseInfoRows(eventApp, { outlineLabel: "Event Outline" })}
              />
              <DetailSection title="Course Creator" rows={creatorRows(eventApp)} />
              <DetailSection title="Presenters" rows={presenterRows(eventApp)} />
            </>
          ) : null}
        </div>
      ) : null}

      {tab === "courses" ? (
        showSessionApps ? (
          <section className="panel" aria-labelledby="sessions-heading">
            <div className="panel-heading-row">
              <div className="panel-heading-wrap">
                <h2 className="panel-heading" id="sessions-heading">Sessions</h2>
                <span className="section-count">{sessionApps.length}</span>
              </div>
              <span className="panel-note">Each session is accredited as its own course</span>
            </div>
            <div className="stack">
              {sessionApps.map((s, i) => (
                <details key={s.id} className="session-item" open={i === 0}>
                  <summary className="session-summary">
                    <span className="cell-strong">
                      {i + 1}. {s.parsed.success ? s.parsed.data.courseTitle : "Session (unreadable)"}
                    </span>
                    {s.parsed.success ? (
                      <span className="row-meta">{s.parsed.data.ceCreditHours.toFixed(1)} hrs</span>
                    ) : null}
                  </summary>
                  {s.parsed.success ? (
                    <div className="session-body stack">
                      <DetailSection title="Course Information" rows={courseInfoRows(s.parsed.data)} />
                      <DetailSection title="Course Creator" rows={creatorRows(s.parsed.data)} />
                      <DetailSection title="Presenters" rows={presenterRows(s.parsed.data)} />
                      <QuizPreviewCard title="Quiz" quiz={s.parsed.data.quiz} />
                    </div>
                  ) : (
                    <p className="session-body banner banner-error" style={{ marginBottom: 0 }}>
                      This session&apos;s application could not be displayed. Contact info@dentalace.org if
                      you need it.
                    </p>
                  )}
                </details>
              ))}
            </div>
          </section>
        ) : event.eventType === "SELECTIVE_INLINE" ? (
          <section className="panel" aria-labelledby="sessions-heading">
            <div className="panel-heading-row">
              <div className="panel-heading-wrap">
                <h2 className="panel-heading" id="sessions-heading">Sessions</h2>
                <span className="section-count">{inlineSessions.length}</span>
              </div>
              <span className="panel-note">Course information and one question each</span>
            </div>
            <p className="field-hint" style={{ marginTop: -6, marginBottom: 14, maxWidth: "70ch" }}>
              Attendees can read each session&apos;s course information before choosing the sessions they
              attended. A correct answer earns that session&apos;s hours on the certificate.
            </p>
            <ul className="stack" style={{ listStyle: "none" }}>
              {inlineSessions.map((s) => {
                // New sessions carry the full front-half application; parse it
                // as such, else fall back to the legacy step1-only slice.
                const full = applicationDataReadSchema.omit({ quiz: true }).safeParse(s.courseInfo ?? {});
                const fullData: ApplicationDataRead | null = full.success ? { ...full.data, quiz: [] } : null;
                const legacy = fullData ? null : sessionCourseInfoReadSchema.safeParse(s.courseInfo ?? {});
                const legacyRows = legacy && legacy.success ? sessionCourseInfoRows(legacy.data) : [];
                return (
                  <li key={s.id} className="session-item">
                    <div className="session-summary">
                      <span className="cell-strong">{s.name ?? "Untitled session"}</span>
                      <span className="row-meta">
                        {s.durationHours ? Number(s.durationHours).toFixed(1) : "?"} hrs
                      </span>
                    </div>
                    <div className="session-body stack">
                      {fullData ? (
                        <>
                          <DetailSection title="Course Information" rows={courseInfoRows(fullData)} />
                          <DetailSection title="Course Creator" rows={creatorRows(fullData)} />
                          <DetailSection title="Presenters" rows={presenterRows(fullData)} />
                        </>
                      ) : legacyRows.length > 0 ? (
                        <div className="inset" style={{ marginTop: 0 }}>
                          <DetailRowsList rows={legacyRows} />
                        </div>
                      ) : (
                        <p className="field-hint">This session predates per-session course information.</p>
                      )}
                      <SessionQuestion question={s.question} label />
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : courseBackedSessions.length > 0 ? (
          <section className="panel" aria-labelledby="attached-heading">
            <div className="panel-heading-row">
              <div className="panel-heading-wrap">
                <h2 className="panel-heading" id="attached-heading">Attached courses</h2>
                <span className="section-count">{courseBackedSessions.length}</span>
              </div>
            </div>
            <ul className="row-list">
              {courseBackedSessions.map((s) => (
                <li key={s.id} className="row-item">
                  <div className="row-main">
                    <span className="row-title">{s.course?.application.courseTitle ?? "Course"}</span>
                    <span className="mono row-meta">{s.course?.courseIdNumber}</span>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <p className="banner">This event has no session records to show.</p>
        )
      ) : null}

      {tab === "assets" ? (
        approvedAssets ? (
          <section className="panel" aria-labelledby="assets-heading">
            <h2 className="panel-heading" id="assets-heading">Event assets</h2>
            <div className="asset-grid">
              {approvedAssets.qrViewUrl && approvedAssets.qrDownloadUrl ? (
                <span className="qr-block">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={approvedAssets.qrViewUrl}
                    alt={`Attendee QR code for ${event.name || event.eventIdNumber}`}
                    width={112}
                    height={112}
                    className="qr-thumb qr-thumb-lg"
                  />
                  <a href={approvedAssets.qrDownloadUrl} className="text-link">
                    Download QR
                  </a>
                </span>
              ) : (
                <span className="row-meta">QR unavailable</span>
              )}
              <ul className="row-list" style={{ flex: 1, minWidth: 240 }}>
                <li className="row-item">
                  <Link href={`/attend/event/${event.attendeeLinkToken}`} className="text-link">
                    Attendee link
                  </Link>
                  <p className="row-meta">Share with attendees to claim their certificate.</p>
                </li>
                {approvedAssets.letterDownloadUrl ? (
                  <li className="row-item">
                    <a
                      href={approvedAssets.letterDownloadUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-link"
                    >
                      Approval letter
                    </a>
                  </li>
                ) : null}
                <li className="row-item">
                  <a href={`/api/events/${event.id}/badge`} className="text-link" title="Download marketing logo">
                    Marketing logo
                  </a>
                </li>
              </ul>
            </div>
          </section>
        ) : (
          <p className="banner">Assets become available after this event is approved.</p>
        )
      ) : null}

      {tab === "survey" ? (
        <>
          <section className="panel" aria-labelledby="survey-heading">
            <h2 className="panel-heading" id="survey-heading">Attendee survey</h2>
            <p className="field-hint" style={{ marginTop: -8, maxWidth: "70ch" }}>
              The survey is optional and ungraded. Attendees see it on the event link after the quiz, and
              their answers never affect their score or credit hours. You can edit it at any time; changes
              apply to attendees who open the link afterwards.
            </p>
            <div className="survey-strip">
              <p className="row-meta">
                <span className="cell-strong">{surveyResponses}</span>{" "}
                {surveyResponses === 1 ? "attendee has" : "attendees have"} responded
              </p>
              <a href={`/api/company/events/${event.id}/survey-export`} className="btn">
                Download responses (CSV)
              </a>
            </div>
          </section>
          <section className="panel">
            <SurveyEditor
              eventId={event.id}
              initial={survey}
              action={saveCompanyEventSurvey}
              copySources={surveySources}
            />
          </section>
        </>
      ) : null}
    </>
  );
}

function Row({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="kv-row">
      <dt>{label}</dt>
      <dd className={mono ? "mono" : undefined}>{value}</dd>
    </div>
  );
}
