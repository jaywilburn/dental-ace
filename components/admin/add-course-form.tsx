"use client";

import { useActionState, useState } from "react";
import { Button, FormActions } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldRow } from "@/components/ui/field";
import { Input, NativeSelect } from "@/components/ui/input";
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

  Fields use components/ui (the Juice form design, app/forms.css) inside the
  console panels. QuizFields is shared with the provider wizard.
*/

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
        <FieldGroup>
          <FieldRow>
            <Field>
              <FieldLabel htmlFor="courseIdNumber" required>
                Course ID
              </FieldLabel>
              <Input
                id="courseIdNumber"
                name="courseIdNumber"
                mono
                defaultValue={values?.courseIdNumber ?? ""}
                required
                maxLength={COURSE_ID_MAX}
                placeholder="e.g. ACE-LEG-00124"
                autoComplete="off"
                aria-invalid={invalid("courseIdNumber")}
                aria-describedby="courseIdNumber-hint"
              />
              <FieldDescription id="courseIdNumber-hint">Printed on the letter and every certificate.</FieldDescription>
              <FieldError errors={errors.courseIdNumber} />
            </Field>
            <Field>
              <FieldLabel htmlFor="legacyCourseId">Previous course number</FieldLabel>
              <Input
                id="legacyCourseId"
                name="legacyCourseId"
                mono
                defaultValue={values?.legacyCourseId ?? ""}
                maxLength={LEGACY_COURSE_ID_MAX}
                autoComplete="off"
                aria-invalid={invalid("legacyCourseId")}
                aria-describedby="legacyCourseId-hint"
              />
              <FieldDescription id="legacyCourseId-hint">Optional, e.g. DA236.</FieldDescription>
              <FieldError errors={errors.legacyCourseId} />
            </Field>
          </FieldRow>
          <Field>
            <FieldLabel htmlFor="courseTitle" required>
              Course title
            </FieldLabel>
            <Input
              id="courseTitle"
              name="courseTitle"
              defaultValue={values?.courseTitle ?? ""}
              required
              minLength={3}
              maxLength={200}
              aria-invalid={invalid("courseTitle")}
            />
            <FieldError errors={errors.courseTitle} />
          </Field>
          <FieldRow>
            <Field>
              <FieldLabel htmlFor="ceHours" required>
                CE hours
              </FieldLabel>
              <Input
                id="ceHours"
                name="ceHours"
                type="number"
                inputMode="decimal"
                min={0.5}
                max={40}
                step={0.01}
                defaultValue={values?.ceHours ?? ""}
                required
                className="tabular-nums"
                aria-invalid={invalid("ceHours")}
              />
              <FieldError errors={errors.ceHours} />
            </Field>
            <Field>
              <FieldLabel htmlFor="courseType" required>
                Subject
              </FieldLabel>
              <NativeSelect
                id="courseType"
                name="courseType"
                defaultValue={values?.courseType ?? ""}
                required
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
              </NativeSelect>
              <FieldError errors={errors.courseType} />
            </Field>
          </FieldRow>
          <FieldRow>
            <Field>
              <FieldLabel htmlFor="deliveryMethod" required>
                Course format
              </FieldLabel>
              <NativeSelect
                id="deliveryMethod"
                name="deliveryMethod"
                defaultValue={values?.deliveryMethod ?? ""}
                required
                aria-invalid={invalid("deliveryMethod")}
                aria-describedby="deliveryMethod-hint"
              >
                <option value="" disabled>
                  Choose a format
                </option>
                {COURSE_FORMATS.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </NativeSelect>
              <FieldDescription id="deliveryMethod-hint">Printed on the letter.</FieldDescription>
              <FieldError errors={errors.deliveryMethod} />
            </Field>
            <Field>
              <FieldLabel htmlFor="approvedOn" required>
                Approval date
              </FieldLabel>
              <Input
                id="approvedOn"
                name="approvedOn"
                type="date"
                max={today}
                value={approvedOn}
                onChange={(e) => setApprovedOn(e.target.value)}
                required
                aria-invalid={invalid("approvedOn")}
                aria-describedby="approvedOn-expiry"
              />
              <FieldDescription id="approvedOn-expiry" className="tabular-nums">
                {validDate
                  ? `Accredited until ${formatDate(expiryIsoFor(approvedOn))} (${ACCREDITATION_YEARS} years). Use today if you don't know the date.`
                  : `Accreditation lasts ${ACCREDITATION_YEARS} years from this date.`}
              </FieldDescription>
              <FieldError errors={errors.approvedOn} />
            </Field>
          </FieldRow>
        </FieldGroup>
      </section>

      <section className="panel" aria-labelledby="add-course-quiz-heading">
        <h2 className="panel-heading" id="add-course-quiz-heading">
          Certificate quiz
        </h2>
        <div className="stack">
          <QuizFields draft={{ quiz: values?.quiz }} errors={errors} />
        </div>
      </section>

      <FormActions>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Add course"}
        </Button>
        <Button type="submit" variant="secondary" name="intent" value="draft" formNoValidate disabled={pending}>
          Save draft
        </Button>
        <FieldDescription className="basis-full">
          Add course puts it on the company&apos;s dashboard. No application credit is used, no email is sent and it is
          recorded in the audit log. Save draft keeps what you have so far, even if fields are blank. Drafts are only
          visible to admins.
        </FieldDescription>
      </FormActions>
    </form>
  );
}
