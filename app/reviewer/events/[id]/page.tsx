import { notFound } from "next/navigation";
import { z } from "zod";
import Link from "next/link";
import { ConsolePageHeader as PageHeader } from "@/components/console/console-shell";
import { requireStaff } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { approveEvent, rejectEvent } from "@/lib/reviewer/event-actions";
import { reopenEvent } from "@/lib/reviewer/reopen-actions";
import { Button, FormActions } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { liveApprovalsFor } from "@/lib/reviewer/committee";
import { canVote, tallyState } from "@/lib/reviewer/committee-rules";
import {
  CommitteeNotice,
  CommitteePanel,
  approveLabel,
} from "@/components/reviewer/committee-panel";
import {
  isEventOnly,
  eventOrgFields,
  sessionCourseInfoReadSchema,
  eventSessionApplicationReadSchema,
  readInlineSessionQuestion,
} from "@/lib/forms/event/schemas";
import {
  applicationDataReadSchema,
  type ApplicationDataRead,
} from "@/lib/forms/application/schemas";
import {
  courseInfoRows,
  creatorRows,
  organizationRows,
  presenterRows,
  sessionCourseInfoRows,
} from "@/lib/forms/application/detail-rows";
import {
  DetailRowsList,
  DetailSection,
  QuizPreviewCard,
} from "@/components/application-form/detail-section";
import { SessionQuestion } from "@/components/events/session-question";
import { SurveyPreview } from "@/components/events/survey-preview";
import { parseStoredSurvey } from "@/lib/events/survey-schemas";
import { surveyResponseCounts } from "@/lib/events/survey-response-counts";
import type { ApplicationStatus, EventType } from "@prisma/client";

const TYPE_LABEL: Record<EventType, string> = {
  FULL_EVENT_QUIZ: "Full attendance · sessions accredited as courses (not reused)",
  FULL_PER_COURSE: "Full attendance · courses reused",
  SELECTIVE_INLINE: "Selective attendance · event only (sessions not reused)",
  SELECTIVE_PER_COURSE: "Selective attendance · courses reused",
};

type QuizItem =
  | { type: "TF"; question: string; correctAnswer: "True" | "False" }
  | { type: "MC"; question: string; options: string[]; correctIndex: number };

/*
  Reviewer event detail. Event-only events under the full-course model list each
  inline session as its full course application; SELECTIVE_INLINE events under
  the lightweight model carry a FULL application per session (Course Info +
  Creator + Presenters in event_sessions.course_info) plus one MC question each;
  per-course events list their attached courses. Legacy pre-July-2026 events
  additionally have an event-level application under eventData.eventApplication.

  EVERY session's application renders EXPANDED by default. On 2026-07-29 a
  reviewer rejected a complete 8-session event with "Where is the information
  about the company? These are only the test questions", because the course
  info sat behind eight unopened <details> and the org fields were never
  rendered at all. `?expand=collapsed` is the opt-out, not the default, and
  the collapse state is server-rendered (no client JS), mirroring the existing
  ?tab= pattern on the company event page.

  The attendee survey (events.survey) is listed read-only whenever the company
  has event surveys on or the event already stores questions, so staff can see
  what the provider built. Admins also get the editor and CSV export links.
*/
export default async function ReviewEventPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; expand?: string; ok?: string }>;
}) {
  const staff = await requireStaff("REVIEWER");
  const { id } = await params;
  const { error, expand, ok } = await searchParams;
  const expanded = expand !== "collapsed";

  // The id is a UUID column; a malformed one (a typo, a truncated link) makes
  // Prisma throw instead of reaching notFound(). Send it to the 404 instead.
  if (!z.guid().safeParse(id).success) notFound();

  const event = await prisma.event.findUnique({
    where: { id },
    include: {
      company: { select: { id: true, name: true, surveyEnabled: true } },
      sessions: {
        orderBy: { position: "asc" },
        include: {
          course: { select: { courseIdNumber: true, application: { select: { courseTitle: true, ceHours: true } } } },
        },
      },
      sessionApplications: {
        orderBy: { sessionPosition: "asc" },
        select: { id: true, sessionPosition: true, applicationData: true },
      },
    },
  });
  if (!event) notFound();

  const data = (event.eventData as Record<string, unknown>) ?? {};
  const quiz = (data.quiz as QuizItem[] | undefined) ?? [];
  const pending = event.status === "PENDING";
  const approvals = pending ? await liveApprovalsFor({ kind: "event", id: event.id }) : [];
  const viewerCanVote = canVote(staff);
  const tally = tallyState(approvals, staff.id);
  const myApproval = approvals.find((a) => a.reviewerId === staff.id);
  const eventOnly = event.eventType ? isEventOnly(event.eventType) : false;

  // Full-course model: parse each session's full application for display.
  const sessionApps = event.sessionApplications.map((a) => {
    // Event sessions carry a single MC question, so parse with the event read
    // schema (variable-length quiz); the shared read schema stays strict-5.
    const parsed = eventSessionApplicationReadSchema.safeParse(a.applicationData);
    return { id: a.id, position: a.sessionPosition ?? 0, parsed };
  });
  const showSessionApps = eventOnly && sessionApps.length > 0;

  // Lightweight SELECTIVE_INLINE events carry the event-level application
  // content (Course Info + Creator + Presenters, no quiz — the per-session
  // questions replace it) under eventData.eventApplication. Tolerant read;
  // events approved before the step existed simply lack the key.
  const eventAppParsed = data.eventApplication
    ? applicationDataReadSchema.omit({ quiz: true }).safeParse(data.eventApplication)
    : null;
  const eventApp: ApplicationDataRead | null = eventAppParsed?.success
    ? { ...eventAppParsed.data, quiz: [] }
    : null;
  const statedHours = eventApp?.ceCreditHours ?? null;
  const operativeHours = event.totalHours != null ? Number(event.totalHours) : null;

  // Org/contact lives on eventData for events (there is no application blob).
  const orgRows = organizationRows(eventOrgFields(event.eventData));

  // Pre-parse each inline session once: the list needs both the rendered rows
  // and a per-session completeness summary, and parsing twice would drift.
  const inlineSessions = event.sessions.map((s, i) => {
    const full = applicationDataReadSchema.omit({ quiz: true }).safeParse(s.courseInfo ?? {});
    const fullData: ApplicationDataRead | null = full.success
      ? { ...full.data, quiz: [] }
      : null;
    const legacy = fullData ? null : sessionCourseInfoReadSchema.safeParse(s.courseInfo ?? {});
    const legacyRows = legacy && legacy.success ? sessionCourseInfoRows(legacy.data) : [];
    return {
      row: s,
      index: i,
      anchor: `session-${i + 1}`,
      fullData,
      legacyRows,
      presenterCount: fullData?.presenters?.length ?? 0,
      // Same parse SessionQuestion renders with, so the ribbon and the
      // question below can never disagree.
      hasQuestion: readInlineSessionQuestion(s.question) !== null,
    };
  });

  const survey = parseStoredSurvey(event.survey);
  const showSurvey = event.company.surveyEnabled || survey.length > 0;
  // The admin survey page 404s for drafts and is read-only while the feature
  // is off; the CSV export 404s while the feature is off.
  const isAdmin = staff.staffRole === "ADMIN";
  const surveyPageLabel = !event.company.surveyEnabled
    ? "View survey"
    : event.status === "APPROVED" && survey.length > 0
      ? "Edit live survey"
      : "Edit survey";
  const showSurveyPageLink = isAdmin && event.status !== "DRAFT";
  const showSurveyExport = isAdmin && event.company.surveyEnabled;
  const surveyResponses =
    showSurvey ? ((await surveyResponseCounts([event.id])).get(event.id) ?? 0) : 0;

  return (
    <>
      <PageHeader
        title={`Review event: ${event.name || "Untitled event"}`}
        subtitle={`${event.company.name} · ${event.eventDate}`}
        action={
          <Link href="/reviewer" className="btn">
            Back to queue
          </Link>
        }
      />

      {ok === "reopened" ? (
        <div role="status" className="banner banner-ok">
          This event is back in the review queue. The provider has been told it
          is under review again, and the original rejection reason is kept below
          for context.
        </div>
      ) : null}

      <div className="detail-stack page-wide">
        <div className="panel">
          <dl className="fact-grid">
            <div>
              <dt>Status</dt>
              <dd>
                <span className={STATUS_TAG[event.status].className}>
                  {STATUS_TAG[event.status].label}
                </span>
              </dd>
            </div>
            <div>
              <dt>Type</dt>
              <dd>{event.eventType ? TYPE_LABEL[event.eventType] : "Not set"}</dd>
            </div>
            <div>
              <dt>Total hours</dt>
              <dd>{event.totalHours ? Number(event.totalHours).toFixed(1) : "Not set"}</dd>
            </div>
            {event.eventIdNumber ? (
              <div>
                <dt>Event ID</dt>
                <dd className="cell-id">{event.eventIdNumber}</dd>
              </div>
            ) : null}
          </dl>
        </div>

        {/* The provider's org + contact, the same section the standalone
            application review shows. Previously only name/admin appeared, as
            two rows inside the status box, so address and phone were invisible. */}
        {orgRows.length > 0 ? (
          <DetailSection title="Organization & Contact" rows={orgRows} />
        ) : (
          <div className="banner banner-warn" style={{ marginBottom: 0 }}>
            This event has no organization or contact details recorded.
          </div>
        )}

        {showSessionApps ? (
          <div className="panel">
            <div className="panel-heading-row" style={{ marginBottom: 6 }}>
              <div className="panel-heading-wrap">
                <h2 className="panel-heading">Sessions</h2>
                <span className="section-count">{sessionApps.length}</span>
                <span className="panel-note">Each accredited as its own course</span>
              </div>
              <Link
                href={`/reviewer/events/${event.id}${expanded ? "?expand=collapsed" : ""}`}
                className="text-link"
              >
                {expanded ? "Collapse all sessions" : "Expand all sessions"}
              </Link>
            </div>
            <p className="field-hint" style={{ marginBottom: 12 }}>
              Approving the event accredits every session below (one Course ID
              each) and issues the combined event ID.
            </p>
            <div className="session-stack">
              {/* open={expanded}, not open={i === 0}: opening only the first
                  session is what let a reviewer miss 7 of 8 applications. */}
              {sessionApps.map((s, i) => (
                <details key={s.id} className="session-block" open={expanded}>
                  <summary className="session-summary">
                    {i + 1}.{" "}
                    {s.parsed.success ? s.parsed.data.courseTitle : "Session (unreadable)"}
                    {s.parsed.success ? (
                      <span className="panel-note">
                        {" "}· {s.parsed.data.ceCreditHours.toFixed(1)} hrs
                      </span>
                    ) : null}
                  </summary>
                  {s.parsed.success ? (
                    <div className="session-body">
                      <DetailSection title="Course Information" rows={courseInfoRows(s.parsed.data)} />
                      <DetailSection title="Course Creator" rows={creatorRows(s.parsed.data)} />
                      <DetailSection title="Presenters" rows={presenterRows(s.parsed.data)} />
                      <QuizPreviewCard title="Quiz" quiz={s.parsed.data.quiz} />
                    </div>
                  ) : (
                    <p className="session-body">
                      <span className="banner banner-error" style={{ display: "block", marginBottom: 0 }}>
                        This session&apos;s application could not be read.
                      </span>
                    </p>
                  )}
                </details>
              ))}
            </div>
          </div>
        ) : event.eventType === "SELECTIVE_INLINE" ? (
          <>
            {eventApp ? (
              <>
                {/* Only the two pre-July-2026 events have an event-level
                    application. Label it so a reviewer does not mistake it for
                    the whole submission. */}
                <DetailSection
                  title="Event-level application (legacy)"
                  rows={courseInfoRows(eventApp, { outlineLabel: "Event Outline" })}
                />
                <DetailSection title="Course Creator (legacy)" rows={creatorRows(eventApp)} />
                <DetailSection title="Presenters (legacy)" rows={presenterRows(eventApp)} />
              </>
            ) : (
              // Rendering nothing here made the page look empty above the
              // questions, which is how a complete submission read as "only the
              // test questions".
              <div className="banner" style={{ marginBottom: 0 }}>
                This event&apos;s course information is captured{" "}
                <strong>per session</strong>. Each of the {inlineSessions.length}{" "}
                sessions below carries its own full application (Course
                Information, Course Creator, and Presenters) plus one multiple
                choice question. They are expanded below.
              </div>
            )}
            <div className="panel">
              <div className="panel-heading-row" style={{ marginBottom: 6 }}>
                <div className="panel-heading-wrap">
                  <h2 className="panel-heading">Sessions</h2>
                  <span className="section-count">{inlineSessions.length}</span>
                  <span className="panel-note">Each with a full course application and one question</span>
                </div>
                <Link
                  href={`/reviewer/events/${event.id}${expanded ? "?expand=collapsed" : ""}`}
                  className="text-link"
                >
                  {expanded ? "Collapse all sessions" : "Expand all sessions"}
                </Link>
              </div>
              <p className="field-hint" style={{ marginBottom: 12 }}>
                Attendees answer one question per attended session; a correct
                answer earns that session&apos;s hours on the certificate.
                {statedHours != null && operativeHours != null && statedHours !== operativeHours
                  ? ` Certificate hours come from the session durations below (${operativeHours.toFixed(1)} total), not the stated CE Credit Hours.`
                  : ""}
              </p>

              {/* Jump list: 8 fully-expanded sessions is a long page. */}
              {inlineSessions.length > 1 ? (
                <p className="field-hint" style={{ marginBottom: 12 }}>
                  Jump to:{" "}
                  {inlineSessions.map((s, i) => (
                    <span key={s.row.id}>
                      {i > 0 ? " · " : ""}
                      <a href={`#${s.anchor}`} className="text-link">
                        {i + 1}. {s.row.name ?? "(untitled)"}
                      </a>
                    </span>
                  ))}
                </p>
              ) : null}

              <ul className="session-stack">
                {inlineSessions.map((s) => (
                  <li key={s.row.id} id={s.anchor} className="session-card">
                    <p className="cell-strong">
                      {s.index + 1}. {s.row.name}{" "}
                      <span className="panel-note">
                        · {s.row.durationHours ? Number(s.row.durationHours).toFixed(1) : "?"} hrs
                      </span>
                    </p>

                    {/* Completeness ribbon: makes "these are only the test
                        questions" impossible to conclude at a glance. */}
                    <p className="session-ribbon">
                      {s.fullData ? (
                        <>
                          <span className="tag-approved">Course info</span>
                          <span className="tag-approved">Creator</span>
                          <span className="tag-approved">Presenters ({s.presenterCount})</span>
                        </>
                      ) : s.legacyRows.length > 0 ? (
                        <span className="tag-approved">Course info</span>
                      ) : (
                        <span className="tag tag-high">No course information</span>
                      )}
                      {s.hasQuestion ? (
                        <span className="tag-approved">Question</span>
                      ) : (
                        <span className="tag tag-high">No question</span>
                      )}
                    </p>

                    <SessionQuestion question={s.row.question} />

                    {s.fullData ? (
                      <details open={expanded} className="session-block" style={{ marginTop: 8 }}>
                        <summary className="session-summary">
                          Full course application: Course Information, Course
                          Creator, and {s.presenterCount}{" "}
                          {s.presenterCount === 1 ? "presenter" : "presenters"}
                        </summary>
                        <div className="session-body">
                          <DetailSection title="Course Information" rows={courseInfoRows(s.fullData)} />
                          <DetailSection title="Course Creator" rows={creatorRows(s.fullData)} />
                          <DetailSection title="Presenters" rows={presenterRows(s.fullData)} />
                        </div>
                      </details>
                    ) : s.legacyRows.length > 0 ? (
                      <details open={expanded} className="session-block" style={{ marginTop: 8 }}>
                        <summary className="session-summary">
                          Course information
                        </summary>
                        <div className="session-body">
                          <DetailRowsList rows={s.legacyRows} />
                        </div>
                      </details>
                    ) : (
                      <p className="field-hint" style={{ marginTop: 8 }}>
                        This session predates per-session course information.
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </>
        ) : event.eventType !== "FULL_EVENT_QUIZ" ? (
          <div className="panel">
            <div className="panel-heading-row">
              <div className="panel-heading-wrap">
                <h2 className="panel-heading">Attached courses</h2>
                <span className="section-count">{event.sessions.length}</span>
              </div>
            </div>
            <dl className="fact-list">
              {event.sessions.map((s) => (
                <div key={s.id} className="fact-row">
                  <dt className="cell-strong">{s.course?.application.courseTitle ?? "(course)"}</dt>
                  <dd className="cell-id">{s.course?.courseIdNumber}</dd>
                </div>
              ))}
            </dl>
          </div>
        ) : (
          <div className="panel">
            <h2 className="panel-heading">Event quiz (legacy)</h2>
            <ol className="quiz-list">
              {quiz.map((q, i) => (
                <li key={i}>
                  <p className="cell-strong">Q{i + 1}. {q.question}</p>
                  {q.type === "TF" ? (
                    <p className="field-hint">Correct: <span className="quiz-correct">{q.correctAnswer}</span></p>
                  ) : (
                    <ol className="quiz-options">
                      {q.options.map((opt, j) => (
                        <li key={j} className={j === q.correctIndex ? "quiz-correct" : undefined}>
                          {opt}{j === q.correctIndex ? " (correct)" : ""}
                        </li>
                      ))}
                    </ol>
                  )}
                </li>
              ))}
            </ol>
          </div>
        )}

        {showSurvey ? (
          <section aria-labelledby="survey-heading" className="panel">
            <div className="panel-heading-row" style={{ marginBottom: 6 }}>
              <div className="panel-heading-wrap">
                <h2 id="survey-heading" className="panel-heading">
                  Attendee survey
                </h2>
                <span className="section-count">
                  {survey.length} {survey.length === 1 ? "question" : "questions"}
                </span>
              </div>
              {isAdmin ? (
                <span className="row-actions">
                  {showSurveyPageLink ? (
                    <Link
                      href={`/admin/companies/${event.company.id}/events/${event.id}/survey`}
                      className="text-link"
                    >
                      {surveyPageLabel}
                    </Link>
                  ) : null}
                  {showSurveyExport ? (
                    <a
                      href={`/api/admin/events/${event.id}/survey-export`}
                      className="text-link"
                    >
                      Download responses (CSV)
                    </a>
                  ) : null}
                </span>
              ) : null}
            </div>
            <p className="field-hint" style={{ marginBottom: 12 }}>
              Optional and ungraded; attendees see it after the quiz and it never
              affects credit.{" "}
              <span className="tabular-nums">{surveyResponses}</span>{" "}
              {surveyResponses === 1 ? "attendee has" : "attendees have"} responded.
              {event.company.surveyEnabled
                ? ""
                : " Event surveys are turned off for this company, so attendees do not see it."}
            </p>
            <SurveyPreview questions={survey} />
          </section>
        ) : null}

        {pending ? (
          <div className="detail-stack">
          <CommitteeNotice error={error} />
          <CommitteePanel approvals={approvals} tally={tally} viewerCanVote={viewerCanVote} />
          {viewerCanVote ? (
          <div className="decision-grid">
            {myApproval ? (
              <div className="panel vote-done">
                <p className="panel-heading" style={{ marginBottom: 4 }}>
                  You approved this on{" "}
                  {myApproval.createdAt.toLocaleDateString("en-US", {
                    month: "long",
                    day: "numeric",
                    year: "numeric",
                  })}
                </p>
                <p className="field-hint">
                  It needs {tally.remaining} more committee approval
                  {tally.remaining === 1 ? "" : "s"}. You can still reject it.
                </p>
              </div>
            ) : (
            <form action={approveEvent} className="panel">
              <input type="hidden" name="eventId" value={event.id} />
              <h2 className="panel-heading">Approve</h2>
              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor="approve-reviewerNotes">Reviewer notes (internal, optional)</FieldLabel>
                  <Textarea id="approve-reviewerNotes" name="reviewerNotes" placeholder="Optional notes" rows={2} />
                </Field>
              </FieldGroup>
              <FormActions divider={false}>
                <Button type="submit" variant="approve">{approveLabel(tally, "event")}</Button>
              </FormActions>
            </form>
            )}
            <form action={rejectEvent} className="panel">
              <input type="hidden" name="eventId" value={event.id} />
              <h2 className="panel-heading">Reject</h2>
              <FieldGroup>
                <Field invalid={error === "reason_required"}>
                  <FieldLabel htmlFor="reject-reason" required>
                    Rejection reason (sent to the company)
                  </FieldLabel>
                  <Textarea
                    id="reject-reason"
                    name="reason"
                    placeholder="Reason for rejection (sent to the company)"
                    rows={2}
                    required
                    aria-invalid={error === "reason_required" ? true : undefined}
                    aria-describedby={error === "reason_required" ? "reject-reason-error" : undefined}
                  />
                  {error === "reason_required" ? (
                    <FieldError id="reject-reason-error">Please give a reason (at least 10 characters).</FieldError>
                  ) : null}
                </Field>
              </FieldGroup>
              <FormActions divider={false}>
                <Button type="submit" variant="critical">
                  Reject event
                </Button>
              </FormActions>
            </form>
          </div>
          ) : null}
          </div>
        ) : event.status === "REJECTED" ? (
          <div className="panel">
            <div className="panel-heading-row" style={{ marginBottom: 8 }}>
              <h2 className="panel-heading">This event was rejected</h2>
              <span className="tag-rejected">Rejected</span>
            </div>
            {event.reviewerNotes ? (
              <p className="vote-notes" style={{ marginBottom: 12 }}>
                Reason given: {event.reviewerNotes}
              </p>
            ) : null}
            <p className="field-hint" style={{ marginBottom: 12 }}>
              If the decision was wrong, put it back in the queue. The provider
              is told it is under review again, the rejection reason is kept,
              and no credit is charged either way.
            </p>
            <form action={reopenEvent} className="inset" style={{ marginTop: 0 }}>
              <input type="hidden" name="eventId" value={event.id} />
              <FieldGroup>
                <Field invalid={error === "reason_required"}>
                  <FieldLabel htmlFor="reopen-reason" required>
                    Why are you reopening this? (recorded in the audit log, not sent
                    to the provider)
                  </FieldLabel>
                  <Textarea
                    id="reopen-reason"
                    name="reason"
                    required
                    minLength={10}
                    rows={2}
                    placeholder="e.g. The application was complete; the details were collapsed on the review page."
                    aria-invalid={error === "reason_required" ? true : undefined}
                    aria-describedby={error === "reason_required" ? "reopen-reason-error" : undefined}
                  />
                  {error === "reason_required" ? (
                    <FieldError id="reopen-reason-error">Give a reason of at least 10 characters.</FieldError>
                  ) : null}
                </Field>
              </FieldGroup>
              <FormActions divider={false}>
                <Button type="submit">Reopen for review</Button>
              </FormActions>
            </form>
          </div>
        ) : (
          <div className="panel field-hint">
            This event is {event.status.toLowerCase()}.{event.reviewerNotes ? ` Notes: ${event.reviewerNotes}` : ""}
          </div>
        )}
      </div>
    </>
  );
}

// The event's status as the same tags the queue and search use, not the raw enum.
const STATUS_TAG: Record<ApplicationStatus, { label: string; className: string }> = {
  PENDING: { label: "Pending", className: "tag-pending" },
  APPROVED: { label: "Approved", className: "tag-approved" },
  REJECTED: { label: "Rejected", className: "tag-rejected" },
  DRAFT: { label: "Draft", className: "tag-pending" },
};

