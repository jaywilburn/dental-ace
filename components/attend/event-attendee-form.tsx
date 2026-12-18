"use client";

import { useId, useRef, useState } from "react";
import { submitEventAttendance, type EventAttendResult } from "@/lib/attend/event-actions";
import { submitEventSurveyOnly } from "@/lib/attend/event-survey-actions";
import { deriveStages, firstFailingStep, stageOfField } from "@/lib/attend/event-stages";
import { COURSE_FORMATS } from "@/lib/forms/application/schemas";
import {
  activeQuizItems,
  selectedHoursTotal,
  type ActiveQuizItem,
  type EventPublicForm,
} from "@/lib/attend/event-form-items";
import { ATTENDANCE_CODE_MAX } from "@/lib/attend/attendance-code";
import { formatCeHours } from "@/lib/attend/format-ce-hours";
import { JurisdictionOptions } from "@/components/jurisdiction-options";
import { ErrorSummary, FieldError, toDisplayErrors } from "@/components/attend/form-errors";
import { EmailField } from "@/components/attend/email-field";
import { ATTEMPTS_NOTICE, lockedOutText, retakesLeftText } from "@/lib/attend/lockout";
import { SubmitConfirmDialog } from "@/components/attend/submit-confirm-dialog";
import { submitConfirmCopy } from "@/lib/attend/submit-confirm";
import {
  SURVEY_FORM_KEY,
  surveyErrorKey,
  surveyVersion,
  validateSurveyResponses,
  type SurveyQuestion,
} from "@/lib/events/survey-schemas";
import {
  SurveyFields,
  countSurveyAnswered,
  type SurveyAnswers,
} from "@/components/attend/survey-fields";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { CheckboxRow, Choice, ChoiceGrid, Input, NativeSelect } from "@/components/ui/input";
import { Button, FormActions } from "@/components/ui/button";

type CourseFormat = (typeof COURSE_FORMATS)[number];

export type { EventPublicForm };

/*
  Event attendee form. Stages are derived, never hard-coded (deriveStages in
  lib/attend/event-stages.ts): identity -> affirm -> [select] -> quiz ->
  review. The selective types (Opt 3/4) add the session-selection step and
  only ask one question per selected session, titled with the session it
  belongs to. Answers are stripped of correctness; scoring is server-side.
  selectedSessionIds + answers submit in item order so the server re-derives
  the same questions.

  When the event has an active host survey, the ungraded survey comes FIRST,
  then "Do you need CE credit for this event?". Yes continues to the
  certificate flow above and submits the survey answers with it; No asks for
  name + email only and submits the survey alone (submitEventSurveyOnly): no
  certificate, no cert credit, no attempt. Survey answers survive switching
  Yes/No and a quiz retake, and never affect credit. When certificates are
  unavailable (ceAvailable false: the host is out of cert credits or the event
  has no certificate form) the CE question is skipped and every attendee takes
  the No-CE path. Only "recorded" ends the No-CE path; a rate-limited or
  inactive result shows next to Submit with every answer kept.

  SELECTIVE_INLINE sessions may ask for an attendance code instead of an MC
  answer (a typed text input). A passed submission cannot be retaken, so the
  review step echoes every typed code, the confirm dialog asks the attendee to
  check them, and the result lists which sessions were and were not credited.

  Styled with the shared form design (components/ui + app/forms.css). There is
  no <form> element: every control is client state, posted by onSubmit.
*/

type Answer =
  | { type: "TF"; answer: "True" | "False" }
  | { type: "MC"; answer: number }
  | { type: "CODE"; answer: string };

/** An answer the attendee has actually given (a blank code does not count). */
function isAnswered(a: Answer | undefined): boolean {
  if (!a) return false;
  return a.type === "CODE" ? a.answer.trim().length > 0 : true;
}

// Stand-in certificate form when none can be claimed: the certificate stages
// never render then (deriveStages skips them), so it is never shown.
const NO_CERTIFICATE_FORM: EventPublicForm = { mode: "full", questions: [] };

/** The two submit outcomes that leave the attendee nothing to fix but to wait or stop. */
type UnavailableStatus = "rate_limited" | "event_inactive";

export function EventAttendeeForm({
  token,
  form: certForm,
  ceAvailable: ceAvailableProp,
  survey,
  courseFormatDefault,
}: {
  token: string;
  eventName: string;
  /** The certificate form, or null when none can be claimed right now. */
  form: EventPublicForm | null;
  /**
   * False when no certificate can be claimed right now (no cert balance, or no
   * certificate form). Only rendered with an active survey: the form then
   * skips the CE question and records the survey only.
   */
  ceAvailable: boolean;
  /** The host's ungraded survey, or null when the event has none active. */
  survey: SurveyQuestion[] | null;
  courseFormatDefault: CourseFormat;
}) {
  const ceAvailable = ceAvailableProp && certForm !== null;
  const form = certForm ?? NO_CERTIFICATE_FORM;
  const selective = form.mode === "selective";
  const perSessionCredit = form.mode === "selective" && form.perSessionCredit === true;
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  // How the attendee took the event, pre-filled to the event's live format and
  // editable to any of the four canonical options; drives the certificate.
  const [courseFormat, setCourseFormat] = useState<CourseFormat>(courseFormatDefault);
  const [today] = useState(todayISO);
  const [completedOn, setCompletedOn] = useState<string>(today);
  const [licenseNumber, setLicenseNumber] = useState("");
  const [licenseType, setLicenseType] = useState("");
  const [licenseStates, setLicenseStates] = useState<string[]>([""]);
  // Additional states are gated behind an explicit "licensed in more than one
  // state?" question (client "Course Completion" form, item 7).
  const [multiState, setMultiState] = useState(false);
  const [affirmed, setAffirmed] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  // Survey answers, keyed by question id. Kept across a retake: the attendee
  // only re-answers the quiz.
  const [surveyAnswers, setSurveyAnswers] = useState<SurveyAnswers>({});
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<EventAttendResult | null>(null);
  // Survey-first events only: the attendee's answer to "Do you need CE
  // credit?" (null until answered). Without certificates there is no choice:
  // the No-CE path is the only one.
  const [needsCeAnswer, setNeedsCe] = useState<boolean | null>(null);
  const needsCe = ceAvailable ? needsCeAnswer : false;
  // The No-CE submit's outcome: recorded ends the flow; a rate-limited or
  // inactive result shows next to Submit with the form (and answers) kept.
  const [surveyRecorded, setSurveyRecorded] = useState(false);
  const [surveyOnlyIssue, setSurveyOnlyIssue] = useState<UnavailableStatus | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  // Server-side validation errors keyed by field. Non-empty only after an
  // "invalid" submit; the form stays mounted so the attendee can fix and retry.
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  function clearFieldError(key: string) {
    setFieldErrors((prev) => {
      if (!(key in prev)) return prev;
      const { [key]: _drop, ...rest } = prev;
      void _drop;
      return rest;
    });
  }

  const cleanStates = Array.from(
    new Set(licenseStates.map((s) => s.trim().toUpperCase()).filter(Boolean)),
  );

  // The questions to answer, with their answer-keys + session labels, in
  // submit order (pure helper; see lib/attend/event-form-items.ts).
  const active = activeQuizItems(form, selectedIds);
  const hasCodes = active.some((a) => a.question.type === "CODE");
  // Selective events confirm before the one-and-only submission (null = no
  // confirmation step for this mode).
  const confirmCopy = submitConfirmCopy(form.mode, { hasCodes });

  // Stage flow: optional stages appear only when this form has them.
  const surveyQuestions = survey && survey.length > 0 ? survey : null;
  const steps = deriveStages({ selective, hasSurvey: surveyQuestions !== null, needsCe, ceAvailable });
  const stage = steps[step];
  const goNext = () => setStep((s) => Math.min(s + 1, steps.length - 1));
  const goBack = () => setStep((s) => Math.max(s - 1, 0));

  // Client-side copy of the server's survey check: errors show inline (and in
  // the summary) and Next stays on this step until they are fixed.
  function onSurveyNext() {
    if (!surveyQuestions) return goNext();
    const checked = validateSurveyResponses(surveyQuestions, surveyAnswers);
    const errors: Record<string, string[]> = {};
    if (!checked.ok) {
      for (const [key, msgs] of Object.entries(checked.errors)) {
        errors[key === SURVEY_FORM_KEY ? SURVEY_FORM_KEY : surveyErrorKey(key)] = msgs;
      }
    }
    setFieldErrors((prev) => ({
      ...Object.fromEntries(Object.entries(prev).filter(([k]) => stageOfField(k, needsCe) !== "survey")),
      ...errors,
    }));
    if (checked.ok) {
      goNext();
      return;
    }
    // Move focus to the first question that needs attention.
    const firstId = surveyQuestions.find((q) => errors[surveyErrorKey(q.id)])?.id;
    if (firstId) {
      document
        .querySelector<HTMLElement>(
          `[data-survey-q="${firstId}"] input, [data-survey-q="${firstId}"] textarea`,
        )
        ?.focus();
    }
  }

  const allAnswered = active.length > 0 && active.every((a) => isAnswered(answers[a.key]));

  // Re-entrancy guard. The confirm dialog's button is not covered by the
  // Submit button's disabled state, so a double press would send two
  // submissions and the second would answer "already certified" over the pass.
  const submitInFlight = useRef(false);

  async function onSubmit() {
    if (submitInFlight.current) return;
    submitInFlight.current = true;
    setSubmitting(true);
    setFieldErrors({});
    try {
      const ordered = active; // already in item order
      const res = await submitEventAttendance({
        token,
        attendeeName: name,
        attendeeEmail: email,
        licenseNumber: licenseNumber || undefined,
        licenseType: licenseType || undefined,
        licenseStates: cleanStates,
        courseFormat,
        completionDate: completedOn,
        selectedSessionIds: selective ? ordered.map((a) => a.key) : [],
        affirmed,
        answers: ordered.map((a) => answers[a.key]),
        // The version lets the server spot a survey edited after this page
        // loaded and ask for a reload (lib/attend/event-actions.ts).
        ...(surveyQuestions
          ? { survey: surveyAnswers, surveyVersion: surveyVersion(surveyQuestions) }
          : {}),
      });
      if (res.status === "invalid") {
        // Keep the form mounted with everything the attendee entered and jump
        // to the first stage that has a failing field (token/unknown-only
        // errors stay on review; the summary shows a generic retry message).
        // A survey edited after this page loaded comes back as a form-level
        // "survey" error asking for a reload (a version check on the server).
        setFieldErrors(res.fieldErrors);
        const failing = firstFailingStep(steps, res.fieldErrors, needsCe);
        if (failing !== null) setStep(failing);
        return;
      }
      setResult(res);
    } finally {
      submitInFlight.current = false;
      setSubmitting(false);
    }
  }

  // The No-CE path: name, email and the survey answers only.
  async function onSurveyOnlySubmit() {
    if (submitInFlight.current || !surveyQuestions) return;
    submitInFlight.current = true;
    setSubmitting(true);
    setFieldErrors({});
    setSurveyOnlyIssue(null);
    try {
      const res = await submitEventSurveyOnly({
        token,
        attendeeName: name,
        attendeeEmail: email,
        survey: surveyAnswers,
        surveyVersion: surveyVersion(surveyQuestions),
      });
      if (res.status === "invalid") {
        // Survey errors go back to the survey (step 0); name/email stay here.
        setFieldErrors(res.fieldErrors);
        const failing = firstFailingStep(steps, res.fieldErrors, needsCe);
        if (failing !== null) setStep(failing);
        return;
      }
      if (res.status === "recorded") setSurveyRecorded(true);
      else setSurveyOnlyIssue(res.status);
    } finally {
      submitInFlight.current = false;
      setSubmitting(false);
    }
  }

  // Switching Yes/No keeps the survey answers (and name/email); errors from
  // the other path's steps no longer apply.
  function chooseNeedsCe(value: boolean) {
    setNeedsCe(value);
    setFieldErrors((prev) =>
      Object.fromEntries(Object.entries(prev).filter(([k]) => stageOfField(k, value) === "survey")),
    );
  }

  if (surveyRecorded) {
    return <Banner tone="ok" title="Thanks, your responses were recorded." body="You can close this page." />;
  }

  // Never rendered by the page (it blocks without certificates or a survey).
  if (!ceAvailable && !surveyQuestions) {
    return <Banner tone="warn" title="Certificates unavailable" body="Certificates are not available for this event right now." />;
  }

  // Name + email, shared by the certificate identity step and the No-CE contact step.
  const nameEmailFields = (
    <NameEmailFields
      name={name}
      email={email}
      errors={fieldErrors}
      onChange={(field, value) => {
        (field === "attendeeName" ? setName : setEmail)(value);
        clearFieldError(field);
      }}
    />
  );

  if (result) {
    return (
      <ResultView
        result={result}
        items={perSessionCredit ? active : []}
        onRetake={() => { setResult(null); setStep(steps.indexOf("quiz")); }}
      />
    );
  }

  return (
    <div className="mt-6 space-y-4">
      <ErrorSummary fieldErrors={toDisplayErrors(fieldErrors)} />
      {stage === "survey" && surveyQuestions && (
        <section className="space-y-4">
          <div className="space-y-1">
            <h2 className="text-balance text-sm font-semibold text-slate-900">Event survey</h2>
            <p className="text-pretty text-xs text-slate-600">
              A few questions from the event host. Questions marked (optional) can be skipped.
              Your answers do not affect CE credit.
            </p>
          </div>
          <SurveyFields
            questions={surveyQuestions}
            answers={surveyAnswers}
            errors={fieldErrors}
            onChange={(id, value) => {
              setSurveyAnswers((p) => ({ ...p, [id]: value }));
              clearFieldError(surveyErrorKey(id));
              clearFieldError(SURVEY_FORM_KEY);
            }}
          />
          <FieldError messages={fieldErrors.survey} />
          <NavButtons onNext={onSurveyNext} />
        </section>
      )}

      {stage === "needsCe" && (
        <section>
          <FieldGroup>
            <FieldSet>
              <FieldLegend>Do you need CE credit for this event?</FieldLegend>
              <FieldDescription>
                Choose Yes to claim your certificate. Choose No to submit your survey answers only.
              </FieldDescription>
              <ChoiceGrid>
                {([["Yes", true], ["No", false]] as const).map(([label, val]) => (
                  <Choice
                    key={label}
                    name="attend-needs-ce"
                    checked={needsCe === val}
                    onChange={() => chooseNeedsCe(val)}
                  >
                    {label}
                  </Choice>
                ))}
              </ChoiceGrid>
            </FieldSet>
            <NavButtons onBack={goBack} onNext={goNext} nextDisabled={needsCe === null} />
          </FieldGroup>
        </section>
      )}

      {stage === "contact" && (
        <section>
          <FieldGroup>
            {!ceAvailable ? (
              <p className="text-pretty text-sm text-slate-700">
                Certificates are not available for this event right now. Your survey answers will still be recorded.
              </p>
            ) : null}
            <p className="text-pretty text-sm text-slate-700">
              Enter your name and email so the event host knows who responded.
            </p>
            {nameEmailFields}
            {/* Next to Submit, with the form kept: the attendee can wait and retry. */}
            {surveyOnlyIssue ? (
              <UnavailableBanner status={surveyOnlyIssue} subject="responses" inline />
            ) : null}
            <NavButtons
              onBack={goBack}
              onNext={onSurveyOnlySubmit}
              nextLabel={submitting ? "Submitting…" : "Submit"}
              nextDisabled={submitting || !name || !email}
            />
          </FieldGroup>
        </section>
      )}

      {stage === "identity" && (
        <section>
          <FieldGroup>
            {nameEmailFields}
            <Field>
              <FieldLabel htmlFor="attend-completed-on">Date you completed the event</FieldLabel>
              <Input
                id="attend-completed-on"
                type="date"
                value={completedOn}
                max={today || undefined}
                onChange={(e) => {
                  setCompletedOn(e.target.value);
                  clearFieldError("completionDate");
                }}
                aria-invalid={fieldErrors.completionDate ? true : undefined}
              />
              <FieldError messages={fieldErrors.completionDate} />
            </Field>
            <Field>
              <FieldLabel htmlFor="attend-course-format">Course format</FieldLabel>
              <NativeSelect
                id="attend-course-format"
                value={courseFormat}
                onChange={(e) => setCourseFormat(e.target.value as CourseFormat)}
              >
                {COURSE_FORMATS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <TextField label="License number" value={licenseNumber} onChange={setLicenseNumber} />
            <Field>
              <FieldLabel htmlFor="attend-license-type">License type</FieldLabel>
              <NativeSelect id="attend-license-type" value={licenseType} onChange={(e) => setLicenseType(e.target.value)}>
                <option value="">Select…</option>
                <option value="RDH">Dental Hygienist (RDH)</option>
                <option value="DDS/DMD">Dentist (DDS / DMD)</option>
                <option value="DA">Dental Assistant (DA)</option>
                <option value="Other">Other</option>
              </NativeSelect>
            </Field>
            <Field>
              <FieldLabel htmlFor="attend-license-state-0">State of licensure</FieldLabel>
              <NativeSelect
                id="attend-license-state-0"
                value={licenseStates[0] ?? ""}
                onChange={(e) => {
                  setLicenseStates((p) => p.map((s, idx) => (idx === 0 ? e.target.value : s)));
                  clearFieldError("licenseStates");
                }}
                aria-invalid={fieldErrors.licenseStates ? true : undefined}
              >
                <option value="">Select your state…</option>
                <JurisdictionOptions />
              </NativeSelect>
              <FieldError messages={fieldErrors.licenseStates} />
            </Field>
            <FieldSet>
              <FieldLegend>Are you licensed in more than one state?</FieldLegend>
              <ChoiceGrid>
                {([["Yes", true], ["No", false]] as const).map(([label, val]) => (
                  <Choice
                    key={label}
                    name="attend-multi-state"
                    checked={multiState === val}
                    // onClick (not onChange) so a tap on the already-selected
                    // option still runs this, exactly like the old toggle
                    // buttons: Yes again re-adds a state row after every extra
                    // row was removed. Keyboard selection fires click too.
                    onClick={() => {
                      setMultiState(val);
                      setLicenseStates((p) => (val ? (p.length < 2 ? [...p, ""] : p) : [p[0] ?? ""]));
                    }}
                    readOnly
                  >
                    {label}
                  </Choice>
                ))}
              </ChoiceGrid>
            </FieldSet>
            {multiState && (
              <FieldSet>
                <FieldLegend>Additional state(s) of licensure</FieldLegend>
                {licenseStates.slice(1).map((st, idx) => {
                  const i = idx + 1;
                  return (
                    <div key={i} className="flex items-center gap-2">
                      <NativeSelect
                        wrapperClassName="min-w-0 flex-1"
                        aria-label={`Additional state ${i}`}
                        value={st}
                        onChange={(e) => setLicenseStates((p) => p.map((s, j) => (j === i ? e.target.value : s)))}
                      >
                        <option value="">Select another state…</option>
                        <JurisdictionOptions />
                      </NativeSelect>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setLicenseStates((p) => p.filter((_, j) => j !== i))}
                        className="shrink-0"
                      >
                        Remove
                      </Button>
                    </div>
                  );
                })}
                {licenseStates.length < 5 && (
                  <button
                    type="button"
                    onClick={() => setLicenseStates((p) => [...p, ""])}
                    className="self-start text-left text-sm font-medium text-ace-dark hover:underline"
                  >
                    + Add another state where you are licensed
                  </button>
                )}
              </FieldSet>
            )}
            <NavButtons
              // First stage without a survey; after the CE question with one.
              onBack={step > 0 ? goBack : undefined}
              onNext={goNext}
              nextDisabled={!name || !email || !completedOn || !cleanStates.length}
            />
          </FieldGroup>
        </section>
      )}

      {stage === "affirm" && (
        <section>
          <FieldGroup>
            <Field>
              <CheckboxRow
                checked={affirmed}
                onChange={(e) => {
                  setAffirmed(e.target.checked);
                  clearFieldError("affirmed");
                }}
                aria-invalid={fieldErrors.affirmed ? true : undefined}
              >
                I affirm that I attended and completed this event{selective ? "'s sessions I select below" : " in full"}.
              </CheckboxRow>
              <FieldError messages={fieldErrors.affirmed} />
            </Field>
            <NavButtons onBack={goBack} onNext={goNext} nextDisabled={!affirmed} />
          </FieldGroup>
        </section>
      )}

      {stage === "select" && form.mode === "selective" && (
        <section>
          <FieldGroup>
            <FieldSet>
              <FieldLegend>Which sessions did you attend?</FieldLegend>
              <ChoiceGrid columns={1}>
                {form.items.map((it) => (
                  <div key={it.id} className="flex min-w-0 flex-col gap-2">
                    <Choice
                      type="checkbox"
                      checked={selectedIds.includes(it.id)}
                      onChange={(e) =>
                        setSelectedIds((p) => (e.target.checked ? [...p, it.id] : p.filter((x) => x !== it.id)))
                      }
                      description={
                        <>
                          <PresentedBy names={it.presenters} className="block" />
                          <span className="block">{it.sub}</span>
                        </>
                      }
                    >
                      {it.label}
                    </Choice>
                    {it.description ? (
                      <p className="px-1 text-xs leading-relaxed text-slate-600">{it.description}</p>
                    ) : null}
                    {/* Expander lives OUTSIDE the label: a summary nested inside it
                        would toggle the checkbox on tap. */}
                    {it.details ? (
                      <details className="px-1">
                        <summary className="cursor-pointer text-xs font-semibold text-slate-700">
                          View details
                        </summary>
                        <div className="mt-2 space-y-2 text-xs text-slate-600">
                          {it.details.format || it.details.category ? (
                            <p>
                              <span className="font-semibold">Format:</span>{" "}
                              {[it.details.format, it.details.category].filter(Boolean).join(" · ")}
                            </p>
                          ) : null}
                          {it.details.objectives ? (
                            <div>
                              <p className="font-semibold">Objectives</p>
                              <p className="whitespace-pre-line">{it.details.objectives}</p>
                            </div>
                          ) : null}
                          {it.details.outline ? (
                            <div>
                              <p className="font-semibold">Outline</p>
                              <p className="max-h-48 overflow-y-auto whitespace-pre-line">
                                {it.details.outline}
                              </p>
                            </div>
                          ) : null}
                        </div>
                      </details>
                    ) : null}
                  </div>
                ))}
              </ChoiceGrid>
              <FieldError messages={fieldErrors.selectedSessionIds} />
            </FieldSet>
            <NavButtons onBack={goBack} onNext={goNext} nextDisabled={selectedIds.length === 0} />
          </FieldGroup>
        </section>
      )}

      {stage === "quiz" && (
        <section>
          <FieldGroup>
            <p className="rounded-[4px] border border-border bg-surface px-3 py-2 text-sm text-slate-700">{ATTEMPTS_NOTICE}</p>
            {active.map(({ key, label, presenters, question: q }) => (
              <FieldSet key={key}>
                <FieldLegend variant="question">
                  {label ? (
                    <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                      {label}
                    </span>
                  ) : null}
                  <PresentedBy names={presenters} className="mb-1 block text-xs font-normal text-slate-600" />
                  {q.question}
                </FieldLegend>
                {q.type === "TF" ? (
                  <ChoiceGrid columns={1}>
                    {(["True", "False"] as const).map((opt) => (
                      <Choice
                        key={opt}
                        name={`attend-answer-${key}`}
                        value={opt}
                        checked={answers[key]?.type === "TF" && answers[key]?.answer === opt}
                        onChange={() => setAnswers((p) => ({ ...p, [key]: { type: "TF", answer: opt } }))}
                      >
                        {opt}
                      </Choice>
                    ))}
                  </ChoiceGrid>
                ) : q.type === "CODE" ? (
                  <Field>
                    <FieldLabel htmlFor={`attend-code-${key}`}>Attendance code</FieldLabel>
                    <Input
                      mono
                      id={`attend-code-${key}`}
                      type="text"
                      value={answers[key]?.type === "CODE" ? answers[key].answer : ""}
                      onChange={(e) => {
                        const answer = e.target.value;
                        setAnswers((p) => ({ ...p, [key]: { type: "CODE", answer } }));
                        clearFieldError("answers");
                      }}
                      maxLength={ATTENDANCE_CODE_MAX}
                      autoComplete="off"
                      autoCorrect="off"
                      spellCheck={false}
                      autoCapitalize="characters"
                      aria-describedby={`attend-code-${key}-hint`}
                    />
                    <FieldDescription id={`attend-code-${key}-hint`}>
                      Enter the code announced during this session. Capital letters and spaces do not matter.
                    </FieldDescription>
                  </Field>
                ) : (
                  <ChoiceGrid columns={1}>
                    {q.options.map((opt, j) => (
                      <Choice
                        key={j}
                        name={`attend-answer-${key}`}
                        value={j}
                        checked={answers[key]?.type === "MC" && answers[key]?.answer === j}
                        onChange={() => setAnswers((p) => ({ ...p, [key]: { type: "MC", answer: j } }))}
                      >
                        {opt}
                      </Choice>
                    ))}
                  </ChoiceGrid>
                )}
              </FieldSet>
            ))}
            <FieldError messages={fieldErrors.answers} />
            <NavButtons onBack={goBack} onNext={goNext} nextDisabled={!allAnswered} />
          </FieldGroup>
        </section>
      )}

      {stage === "review" && (
        <section className="space-y-4">
          <p className="text-sm text-slate-700">Review and submit to claim your certificate.</p>
          <div className="rounded-md bg-slate-50 p-3 text-sm text-slate-700">
            <div><strong>{name}</strong></div>
            <div>{email}</div>
            <div>{licenseType} {licenseNumber} · {cleanStates.join(", ")}</div>
            <div>{courseFormat}</div>
            <div>Completed {completedOn}</div>
            {selective ? <div>{active.length} session{active.length === 1 ? "" : "s"} attended</div> : null}
            {surveyQuestions ? (
              <div className="tabular-nums">
                Survey: {countSurveyAnswered(surveyQuestions, surveyAnswers)} of {surveyQuestions.length} answered
              </div>
            ) : null}
            {selective && active.length > 0 ? (
              <>
                <ul className="mt-2 space-y-1.5 border-t border-slate-200 pt-2">
                  {active.map(({ key, label, presenters, hours, question }) => {
                    const a = answers[key];
                    return (
                      <li key={key} className="flex items-start justify-between gap-3">
                        <span className="min-w-0">
                          <span className="font-medium text-slate-900">{label}</span>
                          <PresentedBy names={presenters} className="block text-xs text-slate-600" />
                          {/* Echo the typed code: a passed submission cannot be
                              retaken, so this is the last chance to catch a typo. */}
                          {question.type === "CODE" ? (
                            <span className="block text-xs text-slate-600">
                              Attendance code:{" "}
                              <span className="break-all font-mono font-medium text-slate-900">
                                {a?.type === "CODE" ? a.answer.trim() : ""}
                              </span>
                            </span>
                          ) : null}
                        </span>
                        <span className="shrink-0 text-xs text-slate-500 tabular-nums">{formatCeHours(hours)}</span>
                      </li>
                    );
                  })}
                </ul>
                {/* Per-session credit: only correctly answered sessions are
                    credited, so the sum of the selected sessions is a ceiling,
                    not a promise. Otherwise one overall pass earns it all. */}
                <div className="mt-2 border-t border-slate-200 pt-2">
                  <div className="flex items-start justify-between gap-3">
                    <span className="font-medium text-slate-900">
                      {perSessionCredit ? "Maximum available" : "Total if you pass"}
                    </span>
                    <span className="shrink-0 font-medium text-slate-900">
                      {formatCeHours(selectedHoursTotal(active))}
                    </span>
                  </div>
                  {perSessionCredit ? (
                    <p className="mt-1 text-xs text-slate-500">
                      Your certificate includes the hours for each session whose question you answer correctly.
                    </p>
                  ) : null}
                </div>
              </>
            ) : null}
          </div>
          {hasCodes ? (
            <p className="text-pretty text-xs text-slate-600">
              Check each attendance code above. Use Back to fix one before you submit.
            </p>
          ) : null}
          <NavButtons onBack={goBack} onNext={confirmCopy ? () => setConfirmOpen(true) : onSubmit} nextLabel={submitting ? "Submitting…" : "Submit"} nextDisabled={submitting} />
        </section>
      )}
      {confirmCopy ? (
        <SubmitConfirmDialog
          copy={confirmCopy}
          open={confirmOpen}
          onCancel={() => setConfirmOpen(false)}
          onConfirm={() => {
            setConfirmOpen(false);
            void onSubmit();
          }}
        />
      ) : null}
    </div>
  );
}

function ResultView({
  result,
  items,
  onRetake,
}: {
  result: EventAttendResult;
  /** The answered sessions, for the per-session credit breakdown (else []). */
  items: ActiveQuizItem[];
  onRetake: () => void;
}) {
  switch (result.status) {
    case "passed": {
      const credited = new Set(result.creditedSessionIds);
      const missed = items.filter((it) => !credited.has(it.key));
      if (items.length === 0) {
        return <Banner tone="ok" title="You passed!" body="Your certificate is on its way by email." />;
      }
      return (
        <div className="space-y-4">
          <Banner tone="ok" title="You passed!" body="Your certificate is on its way by email." />
          <SessionList
            title="On your certificate"
            items={items.filter((it) => credited.has(it.key))}
          />
          {missed.length > 0 ? (
            <SessionList
              title="Not credited"
              note="The answer or attendance code you entered for these sessions did not match, so their hours are not on your certificate."
              items={missed}
            />
          ) : null}
        </div>
      );
    }
    case "failed":
      return (
        <div className="space-y-4">
          <Banner tone="warn" title="Not passed yet" body={result.canRetake ? retakesLeftText(result.retakesLeft) : lockedOutText("event")} />
          {result.canRetake && <Button onClick={onRetake}>Retake quiz</Button>}
        </div>
      );
    case "already_certified":
      return <Banner tone="ok" title="Already certified" body="A certificate was already issued for this email on this event." />;
    case "locked_out":
      return (
        <Banner
          tone="warn"
          title="No attempts remaining"
          body={lockedOutText("event")}
        />
      );
    case "balance_exhausted":
      return <Banner tone="warn" title="Certificates unavailable" body="The host has run out of certificate credits." />;
    case "event_inactive":
    case "rate_limited":
      return <UnavailableBanner status={result.status} subject="certificate claims" />;
    default:
      return <Banner tone="warn" title="Check your entries" body="Some details were missing or invalid." />;
  }
}

/**
 * Rate-limited / inactive, the ONE rendering shared by the certificate result
 * and the No-CE contact step (inline there, next to Submit, form kept).
 */
function UnavailableBanner({
  status,
  subject,
  inline = false,
}: {
  status: UnavailableStatus;
  /** What the event no longer accepts, e.g. "certificate claims". */
  subject: string;
  inline?: boolean;
}) {
  const role = inline ? "alert" : undefined;
  const className = inline ? "" : undefined;
  return status === "rate_limited" ? (
    <Banner tone="warn" title="Too many attempts" body="Please wait a few minutes and try again." role={role} className={className} />
  ) : (
    <Banner tone="warn" title="Event unavailable" body={`This event is no longer accepting ${subject}.`} role={role} className={className} />
  );
}

function SessionList({ title, note, items }: { title: string; note?: string; items: ActiveQuizItem[] }) {
  return (
    <section className="rounded-md bg-slate-50 p-3 text-sm text-slate-700">
      <h3 className="text-balance font-semibold text-slate-900">{title}</h3>
      {note ? <p className="mt-1 text-pretty text-xs text-slate-600">{note}</p> : null}
      <ul className="mt-2 space-y-1.5">
        {items.map((it) => (
          <li key={it.key} className="flex items-start justify-between gap-3">
            <span className="min-w-0 font-medium text-slate-900">{it.label}</span>
            <span className="shrink-0 text-xs text-slate-500 tabular-nums">{formatCeHours(it.hours)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function todayISO(): string {
  const t = new Date();
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
}

function TextField({
  label,
  value,
  onChange,
  type = "text",
  error,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  error?: string[];
}) {
  const id = useId();
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error ? true : undefined}
      />
      <FieldError messages={error} />
    </Field>
  );
}

/** Full name + email, shared by the identity (certificate) and contact (No-CE) steps. */
function NameEmailFields({
  name,
  email,
  errors,
  onChange,
}: {
  name: string;
  email: string;
  errors: Record<string, string[]>;
  onChange: (field: "attendeeName" | "attendeeEmail", value: string) => void;
}) {
  return (
    <>
      <TextField
        label="Full name"
        value={name}
        onChange={(v) => onChange("attendeeName", v)}
        error={errors.attendeeName}
      />
      <EmailField
        value={email}
        onChange={(v) => onChange("attendeeEmail", v)}
        error={errors.attendeeEmail}
      />
    </>
  );
}

/** "Presented by A, B" line; renders nothing when no presenter names are known. */
function PresentedBy({ names, className }: { names?: string[]; className?: string }) {
  if (!names || names.length === 0) return null;
  return <span className={className}>Presented by {names.join(", ")}</span>;
}

function NavButtons({ onBack, onNext, nextDisabled, nextLabel = "Next" }: { onBack?: () => void; onNext: () => void; nextDisabled?: boolean; nextLabel?: string }) {
  return (
    <FormActions align="between">
      {onBack ? (
        <Button variant="secondary" onClick={onBack}>Back</Button>
      ) : <span />}
      <Button onClick={onNext} disabled={nextDisabled}>{nextLabel}</Button>
    </FormActions>
  );
}

function Banner({
  tone,
  title,
  body,
  role,
  className = "mt-6",
}: {
  tone: "ok" | "warn";
  title: string;
  body: string;
  role?: "alert";
  /** Spacing; the result views sit below the page header (mt-6). */
  className?: string;
}) {
  return (
    <div role={role} className={`${className} rounded-lg border p-4 ${tone === "ok" ? "border-green-200 bg-green-50" : "border-amber-200 bg-amber-50"}`}>
      <h2 className="text-base font-semibold text-slate-900">{title}</h2>
      <p className="mt-1 text-sm text-slate-700">{body}</p>
    </div>
  );
}
