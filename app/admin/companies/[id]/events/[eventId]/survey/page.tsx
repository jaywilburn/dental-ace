import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ConsolePageHeader as PageHeader } from "@/components/console/console-shell";
import { SurveyEditor } from "@/components/events/survey-editor";
import { SurveyPreview } from "@/components/events/survey-preview";
import { requireStaff } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { saveAdminEventSurvey } from "@/lib/events/survey-actions";
import { parseStoredSurvey } from "@/lib/events/survey-schemas";
import { surveyResponseCounts } from "@/lib/events/survey-response-counts";
import { surveyCopySources } from "@/lib/events/survey-copy-sources";

/*
  ADMIN editor for an event's attendee survey, reached from the Event surveys
  section on /admin/companies/[id]. Same editor the provider sees on its
  event's Survey tab; saves here go through saveAdminEventSurvey, which writes
  an EVENT_SURVEY_UPDATED audit row. 404 when the event is not this company's
  or is still a draft. While the company has event surveys turned off, the
  stored questions are shown read-only (the save action and CSV export refuse
  then), so turning the switch off never hides what the provider built.
*/

export default async function AdminEventSurveyPage({
  params,
}: {
  params: Promise<{ id: string; eventId: string }>;
}) {
  await requireStaff("ADMIN");
  const { id, eventId } = await params;

  // Both are UUID columns; a malformed id would make Prisma throw instead of
  // falling through to notFound().
  if (!z.guid().safeParse(id).success || !z.guid().safeParse(eventId).success) notFound();

  const event = await prisma.event.findFirst({
    where: { id: eventId, companyId: id },
    select: {
      id: true,
      name: true,
      eventIdNumber: true,
      eventDate: true,
      status: true,
      survey: true,
      company: { select: { id: true, name: true, surveyEnabled: true } },
    },
  });
  if (!event || event.status === "DRAFT") notFound();

  const enabled = event.company.surveyEnabled;
  const questions = parseStoredSurvey(event.survey);
  if (!enabled && questions.length === 0) notFound();
  // Copy sources feed the editor only; the read-only preview never copies.
  const [counts, copySources] = await Promise.all([
    surveyResponseCounts([event.id]),
    enabled ? surveyCopySources(event.company.id, event.id) : Promise.resolve([]),
  ]);
  const responses = counts.get(event.id) ?? 0;
  const title = event.name || event.eventIdNumber || "Untitled event";

  return (
    <div className="page-wide">
      <nav aria-label="Breadcrumb" className="field-hint" style={{ marginBottom: 8 }}>
        <ol style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, listStyle: "none" }}>
          <li>
            <Link href="/admin/companies" className="text-link">
              Companies
            </Link>
          </li>
          <li aria-hidden>/</li>
          <li>
            <Link href={`/admin/companies/${event.company.id}?tab=events`} className="text-link">
              {event.company.name}
            </Link>
          </li>
          <li aria-hidden>/</li>
          <li aria-current="page">Event survey</li>
        </ol>
      </nav>
      <PageHeader
        title={title}
        subtitle={[event.eventIdNumber, event.eventDate, "Attendee survey"].filter(Boolean).join(" · ")}
        action={
          <Link href={`/admin/companies/${event.company.id}?tab=events`} className="btn">
            Back to {event.company.name}
          </Link>
        }
      />

      <div className="stack">
        <section className="panel" aria-labelledby="survey-about-heading">
          <h2 className="panel-heading" id="survey-about-heading">
            Attendee survey
          </h2>
          <p className="field-hint" style={{ marginTop: -8, maxWidth: "70ch" }}>
            Optional and ungraded. Attendees see it on the event link after the quiz, and their answers never affect
            their score or credit hours. The provider can edit the same survey from its event page. Your saves are
            recorded in the audit log.
          </p>
          {enabled ? null : (
            <p className="banner banner-warn" role="status" style={{ marginTop: 14, marginBottom: 0 }}>
              Event surveys are turned off for this company, so attendees do not see this survey and it is read-only
              here. Turn on Event surveys under{" "}
              <Link href={`/admin/companies/${event.company.id}?tab=settings`} className="text-link">
                Settings
              </Link>{" "}
              to edit it and download responses.
            </p>
          )}
          <div className="survey-strip">
            <p className="row-meta">
              <span className="cell-strong">{responses}</span>{" "}
              {responses === 1 ? "attendee has" : "attendees have"} responded
            </p>
            {enabled ? (
              <a href={`/api/admin/events/${event.id}/survey-export`} className="btn">
                Download responses (CSV)
              </a>
            ) : null}
          </div>
        </section>
        <section
          className="panel"
          aria-labelledby={enabled ? "survey-editor-heading" : "survey-preview-heading"}
        >
          {enabled ? (
            <SurveyEditor
              eventId={event.id}
              initial={questions}
              action={saveAdminEventSurvey}
              copySources={copySources}
            />
          ) : (
            <>
              <h2 className="panel-heading" id="survey-preview-heading">
                Survey questions
              </h2>
              <SurveyPreview questions={questions} />
            </>
          )}
        </section>
      </div>
    </div>
  );
}
