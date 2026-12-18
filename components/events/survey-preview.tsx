import {
  SURVEY_TYPE_LABEL,
  type SurveyQuestion,
} from "@/lib/events/survey-schemas";

/*
  Read-only list of an event's attendee survey (events.survey, already parsed
  with parseStoredSurvey), for the staff event detail page. Each question shows
  its prompt, type, required flag and, for choice questions, the options. The
  survey is ungraded, so there is no correct answer to mark.
*/
export function SurveyPreview({ questions }: { questions: readonly SurveyQuestion[] }) {
  if (questions.length === 0) {
    return (
      <p className="empty-state" style={{ padding: 0 }}>
        This event has no survey questions yet.
      </p>
    );
  }
  return (
    <ol style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 12 }}>
      {questions.map((q, i) => (
        <li key={q.id}>
          <p className="row-title" style={{ textWrap: "pretty" }}>
            Q{i + 1}. {q.prompt}
          </p>
          <p className="row-meta">
            {SURVEY_TYPE_LABEL[q.type]} · {q.required ? "Required" : "Optional"}
          </p>
          {"options" in q ? (
            <ul className="field-hint" style={{ marginTop: 4, paddingLeft: 18, listStyle: "disc" }}>
              {q.options.map((opt) => (
                <li key={opt}>{opt}</li>
              ))}
            </ul>
          ) : null}
        </li>
      ))}
    </ol>
  );
}
