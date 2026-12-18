"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button, FormActions } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel, FieldLegend, FieldRow, FieldSet } from "@/components/ui/field";
import { CheckboxRow, Input, Textarea } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select-field";
import {
  SURVEY_FORM_KEY,
  SURVEY_MAX_QUESTIONS,
  SURVEY_OPTIONS_MAX,
  SURVEY_OPTIONS_MIN,
  SURVEY_OPTION_MAX,
  SURVEY_PROMPT_MAX,
  SURVEY_QUESTION_TYPES,
  SURVEY_TYPE_LABEL,
  isChoiceType,
  type SurveyFieldErrors,
  type SurveyQuestion,
  type SurveyQuestionType,
} from "@/lib/events/survey-schemas";
import type { SurveySaveAction, SurveySaveState } from "@/lib/events/survey-save-state";
import {
  appendCopiedQuestions,
  effectiveCopySource,
  type CopiedSurveyQuestion,
  type SurveyCopySource,
} from "@/lib/events/survey-copy";

/*
  Shared editor for an event's attendee survey, mounted on the company event
  page (Survey tab) and the admin survey page. The page passes the matching
  server action; this component never decides who may save.

  The whole list is held in client state and posted as JSON in one hidden
  input, so reordering, deleting and type changes are a single save. Each
  draft has a stable client `key` for React and for error placement; only
  persisted questions send their `id` (the server assigns ids and keeps one
  only for the same question and type, see normalizeSurveyInput).

  Server errors come back keyed by list index ("2.prompt", "3.options.1").
  They are mapped to draft keys using the order captured at submit, so a
  question moved after a failed save keeps its own messages.

  No drag and drop and no animation: Move up / Move down buttons are keyboard
  and screen-reader friendly by default.

  "Copy questions from another event" (copySources, same company only, loaded
  by the page) appends that event's questions as new unsaved drafts. It is all
  or nothing against SURVEY_MAX_QUESTIONS, and nothing persists until Save.

  Controls use components/ui (the Juice form design, app/forms.css); the card
  and list chrome around them uses the console classes (app/portal-ui.css,
  scoped .pui), since both pages that mount it render inside the console shell,
  in a .panel. A rejected control turns red from its aria-invalid.
*/

type Draft = {
  key: string;
  id?: string;
  /** Type as last saved; a change means the server will issue a new id. */
  savedType?: SurveyQuestionType;
  type: SurveyQuestionType;
  prompt: string;
  required: boolean;
  /** Kept while the type is a text type, so switching back restores them. */
  options: string[];
};

/** Per-question field errors: "prompt", "type", "options", "options.1"... */
type QuestionErrors = Record<string, string[]>;
type MappedErrors = { form: string[]; byKey: Record<string, QuestionErrors> };

const NO_ERRORS: MappedErrors = { form: [], byKey: {} };

let tempSeq = 0;
const tempKey = () => `new-${++tempSeq}`;

function fromQuestion(q: SurveyQuestion): Draft {
  return {
    key: q.id,
    id: q.id,
    savedType: q.type,
    type: q.type,
    prompt: q.prompt,
    required: q.required,
    options: isChoiceType(q.type) && "options" in q ? [...q.options] : [],
  };
}

/** A copied question becomes a brand-new draft: fresh key, no id. */
function fromCopy(q: CopiedSurveyQuestion): Draft {
  return {
    key: tempKey(),
    type: q.type,
    prompt: q.prompt,
    required: q.required,
    options: "options" in q ? [...q.options] : [],
  };
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function toPayload(d: Draft) {
  const base = { id: d.id, type: d.type, prompt: d.prompt, required: d.required };
  return isChoiceType(d.type) ? { ...base, options: d.options } : base;
}

function mapErrors(errors: SurveyFieldErrors, keys: readonly string[]): MappedErrors {
  const out: MappedErrors = { form: [], byKey: {} };
  for (const [path, messages] of Object.entries(errors)) {
    const [head, ...rest] = path.split(".");
    const index = Number(head);
    const key = path === SURVEY_FORM_KEY || !Number.isInteger(index) ? undefined : keys[index];
    if (key === undefined) {
      out.form.push(...messages);
      continue;
    }
    // A bare index is a bad or missing discriminator: it belongs on the type.
    const field = rest.length ? rest.join(".") : "type";
    const bucket = (out.byKey[key] ??= {});
    (bucket[field] ??= []).push(...messages);
  }
  return out;
}

function countErrors(e: MappedErrors): number {
  return (
    e.form.length +
    Object.values(e.byKey).reduce((n, q) => n + Object.keys(q).length, 0)
  );
}

export function SurveyEditor({
  eventId,
  initial,
  action,
  copySources = [],
}: {
  eventId: string;
  initial: SurveyQuestion[];
  action: SurveySaveAction;
  /** Other events of the same company with at least one survey question. */
  copySources?: SurveyCopySource[];
}) {
  const [state, formAction, pending] = useActionState<SurveySaveState, FormData>(action, null);
  const [drafts, setDrafts] = useState<Draft[]>(() => initial.map(fromQuestion));
  const [dirty, setDirty] = useState(false);
  const [errors, setErrors] = useState<MappedErrors>(NO_ERRORS);
  const [submittedKeys, setSubmittedKeys] = useState<string[]>([]);
  const [seenState, setSeenState] = useState<SurveySaveState>(state);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState<{ id: string; fallback?: string } | null>(null);
  const [copyFrom, setCopyFrom] = useState(copySources[0]?.eventId ?? "");
  // Derived at render (and read by the handler): a refreshed copySources list
  // can drop the remembered id, so the select and the button fall back to the
  // first source together.
  const copySource = effectiveCopySource(copySources, copyFrom);
  const [copyNotice, setCopyNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  // Adopt each new action result once (adjusting state during render rather
  // than in an effect, so the saved list never flashes the old ids).
  if (state !== seenState) {
    setSeenState(state);
    if (state?.ok) {
      setDrafts(state.questions.map(fromQuestion));
      setErrors(NO_ERRORS);
      setDirty(false);
      // "Save to keep them" is no longer true once they are saved.
      setCopyNotice(null);
    } else if (state) {
      setErrors(mapErrors(state.errors, submittedKeys));
    }
  }

  // Focus moves after the DOM settles: a moved card's button, or the list
  // heading once a deleted card (and the dialog's return target) is gone.
  useEffect(() => {
    if (!focusRequest) return;
    const el =
      document.getElementById(focusRequest.id) ??
      (focusRequest.fallback ? document.getElementById(focusRequest.fallback) : null);
    if (el instanceof HTMLButtonElement && el.disabled && focusRequest.fallback) {
      document.getElementById(focusRequest.fallback)?.focus();
    } else if (el) {
      el.focus();
    } else {
      headingRef.current?.focus();
    }
  }, [focusRequest]);

  const atMax = drafts.length >= SURVEY_MAX_QUESTIONS;
  const savedAt = state?.ok ? state.savedAt : null;
  const errorCount = countErrors(errors);

  function edit(key: string, field: string | null, change: (d: Draft) => Draft) {
    setDrafts((list) => list.map((d) => (d.key === key ? change(d) : d)));
    setDirty(true);
    if (field) {
      // Editing a field clears its message. Adding or removing an option
      // ("options") shifts every option's index, so it clears them all.
      const stale = (f: string) =>
        f === field || (field === "options" && f.startsWith("options."));
      setErrors((e) => {
        const q = e.byKey[key];
        if (!q || !Object.keys(q).some(stale)) return e;
        const rest = Object.fromEntries(Object.entries(q).filter(([f]) => !stale(f)));
        return { ...e, byKey: { ...e.byKey, [key]: rest } };
      });
    }
  }

  function addQuestion() {
    if (atMax) return;
    const key = tempKey();
    setDrafts((list) => [
      ...list,
      { key, type: "SINGLE_CHOICE", prompt: "", required: false, options: ["", ""] },
    ]);
    setDirty(true);
    setFocusRequest({ id: `${key}-prompt` });
  }

  function copyQuestions() {
    const source = effectiveCopySource(copySources, copyFrom);
    if (!source) return;
    const result = appendCopiedQuestions(drafts, source.questions, SURVEY_MAX_QUESTIONS, fromCopy);
    if (!result.ok) {
      setCopyNotice({
        ok: false,
        text:
          result.room === 0
            ? `The survey already has ${SURVEY_MAX_QUESTIONS} questions, the limit. Delete some before copying.`
            : `${source.label} has ${plural(result.needed, "question", "questions")}, but only ${result.room} more ${result.room === 1 ? "fits" : "fit"} (limit ${SURVEY_MAX_QUESTIONS}). Nothing was added.`,
      });
      return;
    }
    setDrafts(result.list);
    setDirty(true);
    setCopyNotice({
      ok: true,
      text: `Added ${plural(result.added, "question", "questions")} from ${source.label}. Save to keep them.`,
    });
  }

  function move(key: string, dir: -1 | 1) {
    setDrafts((list) => {
      const i = list.findIndex((d) => d.key === key);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= list.length) return list;
      const next = [...list];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
    setDirty(true);
    const up = `${key}-move-up`;
    const down = `${key}-move-down`;
    // Keep focus on the same control; at the top or bottom it is disabled, so
    // fall back to the other direction.
    setFocusRequest(dir === -1 ? { id: up, fallback: down } : { id: down, fallback: up });
  }

  function confirmDelete() {
    const key = pendingDelete;
    setPendingDelete(null);
    if (!key) return;
    setDrafts((list) => list.filter((d) => d.key !== key));
    setErrors((e) => {
      if (!e.byKey[key]) return e;
      const byKey = { ...e.byKey };
      delete byKey[key];
      return { ...e, byKey };
    });
    setDirty(true);
    setFocusRequest({ id: "survey-editor-heading" });
  }

  const deleteIndex = pendingDelete ? drafts.findIndex((d) => d.key === pendingDelete) : -1;
  const deleteTarget = deleteIndex >= 0 ? drafts[deleteIndex] : null;

  return (
    <form
      action={formAction}
      onSubmit={() => setSubmittedKeys(drafts.map((d) => d.key))}
      style={{ display: "flex", flexDirection: "column", gap: 16 }}
      noValidate
    >
      <input type="hidden" name="eventId" value={eventId} />
      <input type="hidden" name="questions" value={JSON.stringify(drafts.map(toPayload))} />

      <div className="panel-heading-row" style={{ marginBottom: 0 }}>
        <h2
          id="survey-editor-heading"
          ref={headingRef}
          tabIndex={-1}
          className="panel-heading"
          style={{ marginBottom: 0, outline: "none" }}
        >
          Survey questions
        </h2>
        <p className="panel-note tabular-nums">
          {drafts.length} of {SURVEY_MAX_QUESTIONS} questions
        </p>
      </div>

      {errorCount > 0 ? (
        <div role="alert" className="banner banner-error" style={{ marginBottom: 0 }}>
          <p style={{ fontWeight: 600 }}>
            The survey could not be saved.
            {errorCount > errors.form.length
              ? " Fix the questions marked below, then save again."
              : null}
          </p>
          {errors.form.length > 0 ? (
            <ul style={{ marginTop: 6, paddingLeft: 18, listStyle: "disc" }}>
              {errors.form.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      {/* Locked while a save is in flight: the save adopts the server's list
          when it returns, so anything typed meanwhile would be discarded. The
          posted JSON is captured at submit, before this disables. */}
      <fieldset
        disabled={pending}
        aria-busy={pending}
        style={{ minWidth: 0, opacity: pending ? 0.6 : undefined }}
      >
        {copySources.length > 0 ? (
          <div className="inset" style={{ marginTop: 0, marginBottom: 12 }}>
            <Field>
              <FieldLabel htmlFor="survey-copy-source">Copy questions from another event</FieldLabel>
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                <div style={{ flex: "1 1 240px", minWidth: 0 }}>
                  {/* No name: the choice is client state, never posted with the survey. */}
                  <SelectField
                    id="survey-copy-source"
                    value={copySource?.eventId ?? ""}
                    onValueChange={(value) => {
                      setCopyFrom(value);
                      setCopyNotice(null);
                    }}
                    options={copySources.map((s) => ({
                      value: s.eventId,
                      label: `${s.label} (${plural(s.questions.length, "question", "questions")})`,
                    }))}
                    aria-invalid={copyNotice && !copyNotice.ok ? true : undefined}
                    aria-describedby={copyNotice ? "survey-copy-notice" : undefined}
                  />
                </div>
                <Button
                  variant="secondary"
                  onClick={copyQuestions}
                  aria-describedby={copyNotice ? "survey-copy-notice" : undefined}
                >
                  Add questions
                </Button>
              </div>
              {/* Always mounted so screen readers announce the result. */}
              <p
                id="survey-copy-notice"
                role="status"
                aria-live="polite"
                className="field-hint"
                style={copyNotice && !copyNotice.ok ? { color: "var(--crit-text)" } : undefined}
              >
                {copyNotice?.text}
              </p>
            </Field>
          </div>
        ) : null}

        {drafts.length === 0 ? (
          <div
            className="inset"
            style={{ marginTop: 0, alignItems: "center", textAlign: "center", borderStyle: "dashed", padding: "28px 16px" }}
          >
            <p className="field-hint">
              This event has no survey yet, so attendees go straight from the quiz to their certificate.
            </p>
            <Button onClick={addQuestion}>Add first question</Button>
          </div>
        ) : (
          <ol style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 12 }}>
            {drafts.map((d, i) => (
              <QuestionCard
                key={d.key}
                draft={d}
                index={i}
                total={drafts.length}
                errors={errors.byKey[d.key] ?? {}}
                onEdit={(field, change) => edit(d.key, field, change)}
                onMove={(dir) => move(d.key, dir)}
                onDelete={() => setPendingDelete(d.key)}
              />
            ))}
          </ol>
        )}
      </fieldset>

      <FormActions align="between">
        {drafts.length > 0 ? (
          <Button variant="secondary" onClick={addQuestion} disabled={atMax || pending}>
            {atMax ? `Limit of ${SURVEY_MAX_QUESTIONS} questions reached` : "+ Add question"}
          </Button>
        ) : (
          <span />
        )}
        <div className="row-actions">
          <p role="status" aria-live="polite" className="field-hint">
            {pending
              ? "Saving..."
              : dirty
                ? "You have unsaved changes."
                : savedAt
                  ? `Survey saved at ${new Date(savedAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}.`
                  : null}
          </p>
          {drafts.length > 0 || dirty ? (
            <Button type="submit" disabled={pending}>
              {pending ? "Saving..." : "Save survey"}
            </Button>
          ) : null}
        </div>
      </FormActions>

      <ConfirmDialog
        open={deleteTarget !== null}
        title={`Delete question ${deleteIndex + 1}?`}
        description={
          <>
            <p>
              {deleteTarget?.prompt.trim()
                ? `"${deleteTarget.prompt.trim()}" will be removed from the survey when you save.`
                : "This question will be removed from the survey when you save."}
            </p>
            {deleteTarget?.id ? (
              <p style={{ marginTop: 8 }}>Answers already collected stay in the responses download.</p>
            ) : null}
          </>
        }
        confirmLabel="Delete question"
        destructive
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </form>
  );
}

function QuestionCard({
  draft: d,
  index,
  total,
  errors,
  onEdit,
  onMove,
  onDelete,
}: {
  draft: Draft;
  index: number;
  total: number;
  errors: QuestionErrors;
  onEdit: (field: string | null, change: (d: Draft) => Draft) => void;
  onMove: (dir: -1 | 1) => void;
  onDelete: () => void;
}) {
  const n = index + 1;
  const choice = isChoiceType(d.type);
  const promptId = `${d.key}-prompt`;
  const typeId = `${d.key}-type`;
  const requiredId = `${d.key}-required`;
  const typeChanged = d.id !== undefined && d.savedType !== undefined && d.savedType !== d.type;

  const errId = (field: string) => `${d.key}-${field.replace(/\./g, "-")}-error`;
  const describe = (field: string) => (errors[field]?.length ? errId(field) : undefined);
  const fieldError = (field: string) => <FieldError id={errId(field)} errors={errors[field]} />;

  return (
    <li className="inset" style={{ marginTop: 0, gap: 14 }}>
      <div className="row-main" style={{ paddingBottom: 10, borderBottom: "1px solid var(--border)" }}>
        <h3 className="row-title tabular-nums">Question {n}</h3>
        <div className="row-actions" style={{ gap: 6 }}>
          <Button
            variant="secondary"
            size="sm"
            id={`${d.key}-move-up`}
            onClick={() => onMove(-1)}
            disabled={index === 0}
            aria-label={`Move question ${n} up`}
          >
            <span aria-hidden>↑</span>
          </Button>
          <Button
            variant="secondary"
            size="sm"
            id={`${d.key}-move-down`}
            onClick={() => onMove(1)}
            disabled={index === total - 1}
            aria-label={`Move question ${n} down`}
          >
            <span aria-hidden>↓</span>
          </Button>
          <Button variant="critical" size="sm" onClick={onDelete} aria-label={`Delete question ${n}`}>
            Delete
          </Button>
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <Field>
          <FieldLabel htmlFor={promptId} required>
            Question text
          </FieldLabel>
          <Textarea
            id={promptId}
            value={d.prompt}
            maxLength={SURVEY_PROMPT_MAX}
            rows={2}
            onChange={(e) => {
              const prompt = e.target.value;
              onEdit("prompt", (x) => ({ ...x, prompt }));
            }}
            aria-required="true"
            aria-invalid={errors.prompt?.length ? true : undefined}
            aria-describedby={describe("prompt")}
          />
          <FieldDescription className="tabular-nums" style={{ textAlign: "right" }}>
            {d.prompt.length} / {SURVEY_PROMPT_MAX}
          </FieldDescription>
          {fieldError("prompt")}
        </Field>

        <FieldRow style={{ alignItems: "start" }}>
          <Field>
            <FieldLabel htmlFor={typeId}>Answer type</FieldLabel>
            <SelectField
              id={typeId}
              value={d.type}
              onValueChange={(v) => {
                const type = v as SurveyQuestionType;
                onEdit("type", (x) => ({
                  ...x,
                  type,
                  // Options survive a switch between the two choice types and a
                  // detour through a text type; a first switch to a choice type
                  // starts with the two blanks a choice question needs.
                  options:
                    isChoiceType(type) && x.options.length === 0 ? ["", ""] : x.options,
                }));
              }}
              aria-invalid={errors.type?.length ? true : undefined}
              aria-describedby={describe("type")}
              options={SURVEY_QUESTION_TYPES.map((t) => ({ value: t, label: SURVEY_TYPE_LABEL[t] }))}
            />
            {fieldError("type")}
            {typeChanged ? (
              <FieldDescription>
                Changing the type saves this as a new question. Answers already collected stay in the
                download under the old question.
              </FieldDescription>
            ) : null}
          </Field>

          <Field style={{ paddingTop: 22 }}>
            <CheckboxRow
              id={requiredId}
              checked={d.required}
              onChange={(e) => {
                const required = e.target.checked;
                onEdit("required", (x) => ({ ...x, required }));
              }}
              description="Attendees must answer before they can continue."
            >
              Required
            </CheckboxRow>
            {fieldError("required")}
          </Field>
        </FieldRow>

        {choice ? (
          <OptionsEditor draft={d} n={n} errors={errors} onEdit={onEdit} />
        ) : null}
      </div>
    </li>
  );
}

function OptionsEditor({
  draft: d,
  n,
  errors,
  onEdit,
}: {
  draft: Draft;
  n: number;
  errors: QuestionErrors;
  onEdit: (field: string | null, change: (d: Draft) => Draft) => void;
}) {
  const atMin = d.options.length <= SURVEY_OPTIONS_MIN;
  const atMax = d.options.length >= SURVEY_OPTIONS_MAX;
  const listErrors = errors.options;

  return (
    <FieldSet aria-describedby={listErrors?.length ? `${d.key}-options-error` : undefined}>
      <FieldLegend>
        Options
        <span className="field-hint tabular-nums" style={{ marginLeft: 8, fontWeight: 400, fontSize: 11 }}>
          {SURVEY_OPTIONS_MIN} to {SURVEY_OPTIONS_MAX}
        </span>
      </FieldLegend>
      <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 8 }}>
        {d.options.map((opt, k) => {
          const field = `options.${k}`;
          const msgs = errors[field];
          const inputId = `${d.key}-option-${k}`;
          const errorId = `${d.key}-options-${k}-error`;
          return (
            <li key={k}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span
                  aria-hidden
                  className="field-hint tabular-nums"
                  style={{ width: 20, flexShrink: 0, textAlign: "right", fontSize: 11 }}
                >
                  {k + 1}.
                </span>
                <Input
                  id={inputId}
                  type="text"
                  value={opt}
                  maxLength={SURVEY_OPTION_MAX}
                  aria-label={`Question ${n}, option ${k + 1}`}
                  aria-invalid={msgs?.length ? true : undefined}
                  aria-describedby={msgs?.length ? errorId : undefined}
                  onChange={(e) => {
                    const value = e.target.value;
                    onEdit(field, (x) => ({
                      ...x,
                      options: x.options.map((o, idx) => (idx === k ? value : o)),
                    }));
                  }}
                />
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    onEdit("options", (x) => ({
                      ...x,
                      options: x.options.filter((_, idx) => idx !== k),
                    }))
                  }
                  disabled={atMin}
                  aria-label={`Remove option ${k + 1} from question ${n}`}
                  style={{ flexShrink: 0 }}
                >
                  <span aria-hidden>×</span>
                </Button>
              </div>
              <FieldError id={errorId} errors={msgs} style={{ paddingLeft: 28 }} />
            </li>
          );
        })}
      </ul>
      <FieldError id={`${d.key}-options-error`} errors={listErrors} />
      <div style={{ marginTop: 8 }}>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => onEdit("options", (x) => ({ ...x, options: [...x.options, ""] }))}
          disabled={atMax}
        >
          {atMax ? `Limit of ${SURVEY_OPTIONS_MAX} options reached` : "+ Add option"}
        </Button>
      </div>
    </FieldSet>
  );
}
