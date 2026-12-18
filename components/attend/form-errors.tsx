import { FieldError as UiFieldError } from "@/components/ui/field";

/*
  Shared field-error pieces for the public attendee forms (course + event).
  The submit actions return { status: "invalid", fieldErrors } with static
  schema messages keyed by field; these render them as a summary callout plus
  inline per-field text so the attendee is never stuck on a generic banner.
  Styled with the shared form design (components/ui + app/forms.css).
*/

export const ATTEND_FIELD_LABELS: Record<string, string> = {
  attendeeName: "Full name",
  attendeeEmail: "Email",
  completionDate: "Completion date",
  courseFormat: "Course format",
  licenseNumber: "License number",
  licenseType: "License type",
  licenseStates: "State of licensure",
  affirmed: "Attendance confirmation",
  answers: "Quiz answers",
  selectedSessionIds: "Sessions attended",
  survey: "Survey",
};

/** Folds token/unknown-field errors (nothing the attendee can edit) into one
 *  generic retry entry so the summary never surfaces internal field names. */
export function toDisplayErrors(fieldErrors: Record<string, string[]>): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  let hasUnknown = false;
  // Per-question survey errors ("survey.<questionId>") fold into one "Survey"
  // entry; the exact message shows next to each question.
  let surveyQuestions = 0;
  for (const [key, msgs] of Object.entries(fieldErrors)) {
    if (key.startsWith("survey.")) surveyQuestions += 1;
    else if (key in ATTEND_FIELD_LABELS) out[key] = msgs;
    else hasUnknown = true;
  }
  if (surveyQuestions > 0 && !out.survey) {
    out.survey = [
      surveyQuestions === 1
        ? "One question needs an answer or a fix."
        : `${surveyQuestions} questions need an answer or a fix.`,
    ];
  }
  if (hasUnknown && Object.keys(out).length === 0) {
    out.submission = ["Something went wrong with your submission link. Refresh this page and try again."];
  }
  return out;
}

/** Inline message under one control: the first message only, in the shared
 *  design's FieldError (renders nothing when there is no message). */
export function FieldError({ messages }: { messages?: string[] }) {
  if (!messages?.length) return null;
  return <UiFieldError>{messages[0]}</UiFieldError>;
}

export function ErrorSummary({ fieldErrors }: { fieldErrors: Record<string, string[]> }) {
  const entries = Object.entries(fieldErrors);
  if (!entries.length) return null;
  return (
    <div
      role="alert"
      className="rounded-[4px] border border-[var(--f-error-border)] bg-[var(--f-error-bg)] px-4 py-3 text-[13px] text-[var(--f-error)]"
    >
      <h2 className="text-[13px] font-semibold">Please fix the following</h2>
      <ul className="mt-1.5 space-y-1">
        {entries.map(([key, msgs]) => (
          <li key={key}>
            {key in ATTEND_FIELD_LABELS ? (
              <>
                <span className="font-medium">{ATTEND_FIELD_LABELS[key]}:</span> {msgs.join(" ")}
              </>
            ) : (
              msgs.join(" ")
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
