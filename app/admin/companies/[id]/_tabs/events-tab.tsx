import Link from "next/link";
import { SurveyPreview } from "@/components/events/survey-preview";
import { companyTabHref } from "@/lib/admin/company-tabs";
import type { CompanyRecord } from "@/lib/admin/company-record";

/*
  Event surveys: the optional survey attendees answer after the quiz on each
  event link. Shown only when the feature is on or an event already stores
  questions (lib/admin/company-record.ts decides).
*/

export function EventsTab({ record }: { record: CompanyRecord }) {
  const { company, surveyEvents, responseCounts } = record;
  return (
    <section className="panel" aria-labelledby="events-heading" id="events">
      <h2 className="panel-heading" id="events-heading">Event surveys</h2>
      <p className="field-hint" style={{ marginTop: -8, marginBottom: 12 }}>
        The optional survey attendees answer after the quiz on each event link. Admin edits are recorded in the
        audit log.
      </p>
      {company.surveyEnabled ? null : (
        <p className="banner banner-warn">
          Event surveys are turned off for this company, so attendees do not see these questions and they cannot be
          edited. Turn on Event surveys under{" "}
          <Link href={companyTabHref(company.id, "settings")} className="text-link">
            Settings
          </Link>{" "}
          to edit them and download responses.
        </p>
      )}
      {surveyEvents.length === 0 ? (
        <p className="empty-state">No submitted events yet.</p>
      ) : (
        <ul className="row-list">
          {surveyEvents.map((e) => {
            const questions = e.questions.length;
            const responses = responseCounts.get(e.id) ?? 0;
            const live = e.status === "APPROVED" && questions > 0;
            return (
              <li key={e.id} className="row-item">
                <div className="row-main">
                  <div style={{ minWidth: 0 }}>
                    <p className="row-title">{e.name || "Untitled event"}</p>
                    <p className="row-meta">
                      {e.eventIdNumber ? <span className="mono">{e.eventIdNumber}</span> : e.status}
                      {e.eventDate ? ` · ${e.eventDate}` : null}
                      {` · ${questions} question${questions === 1 ? "" : "s"}`}
                      {` · ${responses} response${responses === 1 ? "" : "s"}`}
                    </p>
                  </div>
                  <div className="row-actions">
                    <Link
                      href={`/admin/companies/${company.id}/events/${e.id}/survey`}
                      className={questions > 0 || !company.surveyEnabled ? "btn" : "btn btn-primary"}
                    >
                      {!company.surveyEnabled
                        ? "View survey"
                        : live
                          ? "Edit live survey"
                          : questions > 0
                            ? "Edit survey"
                            : "Add survey"}
                    </Link>
                    {company.surveyEnabled ? (
                      <a href={`/api/admin/events/${e.id}/survey-export`} className="btn">
                        Download responses
                      </a>
                    ) : null}
                  </div>
                </div>
                {questions > 0 ? (
                  <details className="inset">
                    <summary className="row-title" style={{ cursor: "pointer" }}>
                      View the {questions} survey question{questions === 1 ? "" : "s"}
                    </summary>
                    <SurveyPreview questions={e.questions} />
                  </details>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
