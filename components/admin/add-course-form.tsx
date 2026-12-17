"use client";

import { useActionState, useState } from "react";
import { FieldError } from "@/components/application-form/field-errors";
import { QuizFields } from "@/components/application-form/steps/quiz-fields";
import { CATEGORIES, COURSE_FORMATS } from "@/lib/forms/application/schemas";
import { FORM_LEVEL_KEY } from "@/lib/forms/field-errors";
import {
  ACCREDITATION_YEARS,
  COURSE_ID_MAX,
  LEGACY_COURSE_ID_MAX,
  expiryIsoFor,
  type AddCourseState,
  type AddCourseValues,
} from "@/lib/admin/course-add-rules";

/*
  Client half of /admin/companies/[id]/courses/new. A client component only so
  a rejected submit can come back with field errors AND everything the admin
  typed (useActionState): the redirect-with-?error pattern the smaller admin
  forms use would wipe five quiz questions on one typo. The form remounts on
  each rejection (key={attempt}) so the echoed values become its defaults again,
  since React 19 resets uncontrolled inputs after an action.

  "Save draft" posts the same form with intent=draft and formNoValidate, so the
  browser's required checks don't block saving half a course; the action
  redirects back here on the saved draft.

  Styled with the console classes (app/portal-ui.css); the page renders inside
  the admin console shell. QuizFields is shared with the provider wizard and
  keeps its own styling.
*/

const INVALID_STYLE: React.CSSProperties = { borderColor: "var(--crit-border)" };
const FULL_ROW: React.CSSProperties = { gridColumn: "1 / -1" };

/** Label for a control rendered after it (not nested), with the optional
 *  required mark and inline hint the wizard's FormLabel used to show. */
function FieldLabel({
  htmlFor,
  required,
  hint,
  children,
}: {
  htmlFor: string;
  required?: boolean;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label htmlFor={htmlFor} className="field-label">
      {children}
      {required ? (
        <span aria-hidden="true" style={{ marginLeft: 3, color: "var(--crit-text)" }}>
          *
        </span>
      ) : null}
      {hint ? (
        <span className="field-hint" style={{ marginLeft: 8, fontWeight: 400, fontSize: 11 }}>
          {hint}
        </span>
      ) : null}
    </label>
  );
}

type Action = (prev: AddCourseState, formData: FormData) => Promise<AddCourseState>;

function formatDate(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function AddCourseForm({
  action,
  companyId,
  today,
  draftId,
  draftValues,
}: {
  action: Action;
  companyId: string;
  /** YYYY-MM-DD in the app time zone; the approval date's default and max. */
  today: string;
  /** Set when continuing a saved draft. */
  draftId?: string;
  draftValues?: AddCourseValues;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <CourseFields
      key={state?.attempt ?? 0}
      formAction={formAction}
      pending={pending}
      companyId={companyId}
      today={today}
      errors={state?.errors ?? {}}
      values={state?.values ?? draftValues ?? null}
      draftId={draftId}
    />
  );
}

function CourseFields({
  formAction,
  pending,
  companyId,
  today,
  errors,
  values,
  draftId,
}: {
  formAction: (formData: FormData) => void;
  pending: boolean;
  companyId: string;
  today: string;
  errors: Record<string, string[]>;
  values: AddCourseValues | null;
  draftId?: string;
}) {
  const [approvedOn, setApprovedOn] = useState(values?.approvedOn || today);
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(approvedOn);
  const errorCount = Object.keys(errors).length;
  const invalid = (key: string) => (errors[key] ? true : undefined);

  const invalidStyle = (key: string) => (errors[key] ? INVALID_STYLE : undefined);

  return (
    <form action={formAction} className="stack">
      <input type="hidden" name="companyId" value={companyId} />
      {draftId ? <input type="hidden" name="draftId" value={draftId} /> : null}

      {errorCount > 0 ? (
        <div role="alert" className="banner banner-error" style={{ marginBottom: 0 }}>
          <p style={{ fontWeight: 600 }}>The course was not added.</p>
          <p>
            {errors[FORM_LEVEL_KEY]?.join(" ") ??
              `Fix the ${errorCount === 1 ? "field" : `${errorCount} fields`} marked below and try again.`}
          </p>
        </div>
      ) : null}

      <section className="panel" aria-labelledby="add-course-heading">
        <h2 className="panel-heading" id="add-course-heading">
          Course
        </h2>
        <div className="form-grid" style={{ gap: 16 }}>
          <div>
            <FieldLabel htmlFor="courseIdNumber" required hint="Printed on the letter and every certificate">
              Course ID
            </FieldLabel>
            <input
              id="courseIdNumber"
              name="courseIdNumber"
              defaultValue={values?.courseIdNumber ?? ""}
              required
              maxLength={COURSE_ID_MAX}
              placeholder="e.g. ACE-LEG-00124"
              autoComplete="off"
              className="field"
              style={{ fontFamily: "var(--pui-mono)", ...invalidStyle("courseIdNumber") }}
              aria-invalid={invalid("courseIdNumber")}
            />
            <FieldError messages={errors.courseIdNumber} />
          </div>
          <div>
            <FieldLabel htmlFor="legacyCourseId" hint="Optional, e.g. DA236">
              Previous course number
            </FieldLabel>
            <input
              id="legacyCourseId"
              name="legacyCourseId"
              defaultValue={values?.legacyCourseId ?? ""}
              maxLength={LEGACY_COURSE_ID_MAX}
              autoComplete="off"
              className="field"
              style={invalidStyle("legacyCourseId")}
              aria-invalid={invalid("legacyCourseId")}
            />
            <FieldError messages={errors.legacyCourseId} />
          </div>
          <div style={FULL_ROW}>
            <FieldLabel htmlFor="courseTitle" required>
              Course title
            </FieldLabel>
            <input
              id="courseTitle"
              name="courseTitle"
              defaultValue={values?.courseTitle ?? ""}
              required
              minLength={3}
              maxLength={200}
              className="field"
              style={invalidStyle("courseTitle")}
              aria-invalid={invalid("courseTitle")}
            />
            <FieldError messages={errors.courseTitle} />
          </div>
          <div>
            <FieldLabel htmlFor="ceHours" required>
              CE hours
            </FieldLabel>
            <input
              id="ceHours"
              name="ceHours"
              type="number"
              inputMode="decimal"
              min={0.5}
              max={40}
              step={0.01}
              defaultValue={values?.ceHours ?? ""}
              required
              className="field tabular-nums"
              style={invalidStyle("ceHours")}
              aria-invalid={invalid("ceHours")}
            />
            <FieldError messages={errors.ceHours} />
          </div>
          <div>
            <FieldLabel htmlFor="courseType" required>
              Subject
            </FieldLabel>
            <select
              id="courseType"
              name="courseType"
              defaultValue={values?.courseType ?? ""}
              required
              className="field"
              style={invalidStyle("courseType")}
              aria-invalid={invalid("courseType")}
            >
              <option value="" disabled>
                Choose a subject
              </option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <FieldError messages={errors.courseType} />
          </div>
          <div>
            <FieldLabel htmlFor="deliveryMethod" required hint="Printed on the letter">
              Course format
            </FieldLabel>
            <select
              id="deliveryMethod"
              name="deliveryMethod"
              defaultValue={values?.deliveryMethod ?? ""}
              required
              className="field"
              style={invalidStyle("deliveryMethod")}
              aria-invalid={invalid("deliveryMethod")}
            >
              <option value="" disabled>
                Choose a format
              </option>
              {COURSE_FORMATS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
            <FieldError messages={errors.deliveryMethod} />
          </div>
          <div>
            <FieldLabel htmlFor="approvedOn" required hint="Today if you don't know it">
              Approval date
            </FieldLabel>
            <input
              id="approvedOn"
              name="approvedOn"
              type="date"
              max={today}
              value={approvedOn}
              onChange={(e) => setApprovedOn(e.target.value)}
              required
              className="field"
              style={invalidStyle("approvedOn")}
              aria-invalid={invalid("approvedOn")}
              aria-describedby="approvedOn-expiry"
            />
            <p id="approvedOn-expiry" className="field-hint tabular-nums" style={{ marginTop: 6 }}>
              {validDate
                ? `Accredited until ${formatDate(expiryIsoFor(approvedOn))} (${ACCREDITATION_YEARS} years).`
                : `Accreditation lasts ${ACCREDITATION_YEARS} years from this date.`}
            </p>
            <FieldError messages={errors.approvedOn} />
          </div>
        </div>
      </section>

      <section className="panel" aria-labelledby="add-course-quiz-heading">
        <h2 className="panel-heading" id="add-course-quiz-heading">
          Certificate quiz
        </h2>
        <div className="stack">
          <QuizFields draft={{ quiz: values?.quiz }} errors={errors} />
        </div>
      </section>

      <div className="stack-tight">
        <div className="row-actions">
          <button
            type="submit"
            disabled={pending}
            className="btn btn-primary"
            style={pending ? { opacity: 0.6 } : undefined}
          >
            {pending ? "Saving…" : "Add course"}
          </button>
          <button
            type="submit"
            name="intent"
            value="draft"
            formNoValidate
            disabled={pending}
            className="btn"
            style={pending ? { opacity: 0.6 } : undefined}
          >
            Save draft
          </button>
        </div>
        <p className="field-hint" style={{ marginTop: 4 }}>
          Add course puts it on the company&apos;s dashboard. No application credit is used, no email is sent and it is
          recorded in the audit log. Save draft keeps what you have so far, even if fields are blank. Drafts are only
          visible to admins.
        </p>
      </div>
    </form>
  );
}
