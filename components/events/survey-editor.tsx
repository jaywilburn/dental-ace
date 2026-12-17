"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { FieldError } from "@/components/application-form/field-errors";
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

  Styled with the console classes (app/portal-ui.css, scoped .pui): both pages
  that mount it render inside the console shell, in a .panel.
*/

/** Red border on a control the server rejected, so the text is not the only signal. */
const INVALID_STYLE: React.CSSProperties = { borderColor: "var(--crit-border)" };

/** .btn has no disabled look of its own. */
function disabledStyle(disabled: boolean): React.CSSProperties | undefined {
  return disabled ? { opacity: 0.45, cursor: "not-allowed" } : undefined;
}

function RequiredMark() {
  return (
    <span aria-hidden="true" style={{ marginLeft: 3, color: "var(--crit-text)" }}>
      *
    </span>
  );
}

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
}: {
  eventId: string;
  initial: SurveyQuestion[];
  action: SurveySaveAction;
}) {
  const [state, formAction, pending] = useActionState<SurveySaveState, FormData>(action, null);
  const [drafts, setDrafts] = useState<Draft[]>(() => initial.map(fromQuestion));
  const [dirty, setDirty] = useState(false);
  const [errors, setErrors] = useState<MappedErrors>(NO_ERRORS);
  const [submittedKeys, setSubmittedKeys] = useState<string[]>([]);
  const [seenState, setSeenState] = useState<SurveySaveState>(state);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState<{ id: string; fallback?: string } | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  // Adopt each new action result once (adjusting state during render rather
  // than in an effect, so the saved list never flashes the old ids).
  if (state !== seenState) {
    setSeenState(state);
    if (state?.ok) {
      setDrafts(state.questions.map(fromQuestion));
      setErrors(NO_ERRORS);
      setDirty(false);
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
        {drafts.length === 0 ? (
          <div
            className="inset"
            style={{ marginTop: 0, alignItems: "center", textAlign: "center", borderStyle: "dashed", padding: "28px 16px" }}
          >
            <p className="field-hint">
              This event has no survey yet, so attendees go straight from the quiz to their certificate.
            </p>
            <button type="button" onClick={addQuestion} className="btn btn-primary">
              Add first question
            </button>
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

      <div
        className="survey-strip"
        style={{ marginTop: 0, borderTopColor: "var(--border)" }}
      >
        {drafts.length > 0 ? (
          <button
            type="button"
            onClick={addQuestion}
            disabled={atMax || pending}
            className="btn"
            style={disabledStyle(atMax || pending)}
          >
            {atMax ? `Limit of ${SURVEY_MAX_QUESTIONS} questions reached` : "+ Add question"}
          </button>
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
            <button
              type="submit"
              disabled={pending}
              className="btn btn-primary"
              style={pending ? { opacity: 0.7, cursor: "wait" } : undefined}
            >
              {pending ? "Saving..." : "Save survey"}
            </button>
          ) : null}
        </div>
      </div>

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
  const fieldError = (field: string) =>
    errors[field]?.length ? (
      <div id={errId(field)}>
        <FieldError messages={errors[field]} />
      </div>
    ) : null;

  return (
    <li
      className="inset"
      style={{
        marginTop: 0,
        gap: 14,
        ...(Object.keys(errors).length > 0 ? INVALID_STYLE : null),
      }}
    >
      <div className="row-main" style={{ paddingBottom: 10, borderBottom: "1px solid var(--border)" }}>
        <h3 className="row-title tabular-nums">Question {n}</h3>
        <div className="row-actions" style={{ gap: 6 }}>
          <button
            type="button"
            id={`${d.key}-move-up`}
            onClick={() => onMove(-1)}
            disabled={index === 0}
            aria-label={`Move question ${n} up`}
            className="btn"
            style={{ minWidth: 30, padding: "0 8px", ...disabledStyle(index === 0) }}
          >
            <span aria-hidden>↑</span>
          </button>
          <button
            type="button"
            id={`${d.key}-move-down`}
            onClick={() => onMove(1)}
            disabled={index === total - 1}
            aria-label={`Move question ${n} down`}
            className="btn"
            style={{ minWidth: 30, padding: "0 8px", ...disabledStyle(index === total - 1) }}
          >
            <span aria-hidden>↓</span>
          </button>
          <button
            type="button"
            onClick={onDelete}
            aria-label={`Delete question ${n}`}
            className="btn btn-critical"
          >
            Delete
          </button>
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div>
          <label htmlFor={promptId} className="field-label">
            Question text
            <RequiredMark />
          </label>
          <textarea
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
            className="field"
            style={{ minHeight: 64, resize: "vertical", ...(errors.prompt?.length ? INVALID_STYLE : null) }}
          />
          <p className="field-hint tabular-nums" style={{ marginTop: 4, textAlign: "right", fontSize: 11 }}>
            {d.prompt.length} / {SURVEY_PROMPT_MAX}
          </p>
          {fieldError("prompt")}
        </div>

        <div className="form-grid" style={{ alignItems: "start" }}>
          <div>
            <label htmlFor={typeId} className="field-label">
              Answer type
            </label>
            <select
              id={typeId}
              value={d.type}
              onChange={(e) => {
                const type = e.target.value as SurveyQuestionType;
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
              className="field"
              style={errors.type?.length ? INVALID_STYLE : undefined}
            >
              {SURVEY_QUESTION_TYPES.map((t) => (
                <option key={t} value={t}>
                  {SURVEY_TYPE_LABEL[t]}
                </option>
              ))}
            </select>
            {fieldError("type")}
            {typeChanged ? (
              <p className="field-hint" style={{ marginTop: 6 }}>
                Changing the type saves this as a new question. Answers already collected stay in the
                download under the old question.
              </p>
            ) : null}
          </div>

          <div style={{ paddingTop: 22 }}>
            <label
              htmlFor={requiredId}
              style={{ display: "flex", alignItems: "flex-start", gap: 8, cursor: "pointer" }}
            >
              <input
                id={requiredId}
                type="checkbox"
                checked={d.required}
                onChange={(e) => {
                  const required = e.target.checked;
                  onEdit("required", (x) => ({ ...x, required }));
                }}
                style={{ width: 16, height: 16, marginTop: 2, flexShrink: 0, accentColor: "var(--navy)" }}
              />
              <span>
                <span className="row-title" style={{ display: "block", fontSize: 12.5 }}>
                  Required
                </span>
                <span className="field-hint" style={{ display: "block" }}>
                  Attendees must answer before they can continue.
                </span>
              </span>
            </label>
            {fieldError("required")}
          </div>
        </div>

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
    <fieldset aria-describedby={listErrors?.length ? `${d.key}-options-error` : undefined}>
      <legend className="field-label" style={{ marginBottom: 6 }}>
        Options
        <span className="field-hint tabular-nums" style={{ marginLeft: 8, fontWeight: 400, fontSize: 11 }}>
          {SURVEY_OPTIONS_MIN} to {SURVEY_OPTIONS_MAX}
        </span>
      </legend>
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
                <input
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
                  className="field"
                  style={{ marginTop: 0, ...(msgs?.length ? INVALID_STYLE : null) }}
                />
                <button
                  type="button"
                  onClick={() =>
                    onEdit("options", (x) => ({
                      ...x,
                      options: x.options.filter((_, idx) => idx !== k),
                    }))
                  }
                  disabled={atMin}
                  aria-label={`Remove option ${k + 1} from question ${n}`}
                  className="btn"
                  style={{ minWidth: 30, padding: "0 8px", flexShrink: 0, fontSize: 14, ...disabledStyle(atMin) }}
                >
                  <span aria-hidden>×</span>
                </button>
              </div>
              {msgs?.length ? (
                <div id={errorId} style={{ paddingLeft: 28 }}>
                  <FieldError messages={msgs} />
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      {listErrors?.length ? (
        <div id={`${d.key}-options-error`}>
          <FieldError messages={listErrors} />
        </div>
      ) : null}
      <button
        type="button"
        onClick={() => onEdit("options", (x) => ({ ...x, options: [...x.options, ""] }))}
        disabled={atMax}
        className="btn"
        style={{ marginTop: 8, ...disabledStyle(atMax) }}
      >
        {atMax ? `Limit of ${SURVEY_OPTIONS_MAX} options reached` : "+ Add option"}
      </button>
    </fieldset>
  );
}
