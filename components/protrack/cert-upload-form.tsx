"use client";

import { useActionState, useRef } from "react";
import { uploadCertificate } from "@/lib/protrack/cert-actions";
import {
  type CertActionState,
  CATEGORY_OPTIONS,
  ACCREDITATION_OPTIONS,
  DELIVERY_OPTIONS,
} from "@/lib/protrack/cert-options";
import { Button, ButtonLink, FormActions } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel, FieldRow } from "@/components/ui/field";
import { FileDropzone } from "@/components/ui/file-dropzone";
import { Input, NativeSelect } from "@/components/ui/input";

// Fields use components/ui (the Juice form design, app/forms.css).

export function CertUploadForm({
  categoryOptions = CATEGORY_OPTIONS,
}: {
  /** Category names from the user's state requirement; falls back to the generic list. */
  categoryOptions?: readonly string[];
}) {
  const [state, formAction, isPending] = useActionState<CertActionState, FormData>(
    uploadCertificate,
    {},
  );
  const errors = state.fieldErrors ?? {};
  const invalid = (key: keyof typeof errors) => (errors[key] ? true : undefined);

  const inputRef = useRef<HTMLInputElement>(null);

  // Dropping a file anywhere on the strip puts it in the real file input, then
  // fires `change` so the dropzone shows the chosen file's name.
  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    const dropped = e.dataTransfer.files;
    if (dropped.length && inputRef.current) {
      inputRef.current.files = dropped;
      inputRef.current.dispatchEvent(new Event("change", { bubbles: true }));
    }
  }

  return (
    <form action={formAction}>
      <FieldGroup>
        {state.error ? (
          <p role="alert" className="banner banner-error" style={{ marginBottom: 0 }}>
            {state.error}
          </p>
        ) : null}

        <div onDragOver={(e) => e.preventDefault()} onDrop={handleDrop}>
          <FileDropzone
            ref={inputRef}
            id="certFile"
            name="file"
            accept=".pdf,.jpg,.jpeg,.png"
            title="Drag a certificate here, or click to browse"
            meta="PDF, JPG, or PNG · max 10MB · optional"
          />
        </div>

        <Field>
          <FieldLabel htmlFor="courseTitle" required>
            Course name
          </FieldLabel>
          <Input id="courseTitle" name="courseTitle" required aria-invalid={invalid("courseTitle")} />
          <FieldError errors={[errors.courseTitle]} />
        </Field>

        <FieldRow>
          <Field>
            <FieldLabel htmlFor="provider" required>
              Provider / organization
            </FieldLabel>
            <Input id="provider" name="provider" required aria-invalid={invalid("provider")} />
            <FieldError errors={[errors.provider]} />
          </Field>
          <Field>
            <FieldLabel htmlFor="accreditationType" required>
              Accreditation type
            </FieldLabel>
            <NativeSelect
              id="accreditationType"
              name="accreditationType"
              defaultValue=""
              required
              aria-invalid={invalid("accreditationType")}
            >
              <option value="" disabled>
                Select one
              </option>
              {ACCREDITATION_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </NativeSelect>
            <FieldError errors={[errors.accreditationType]} />
          </Field>
        </FieldRow>

        <FieldRow>
          <Field>
            <FieldLabel htmlFor="category" required>
              CE category
            </FieldLabel>
            <NativeSelect id="category" name="category" defaultValue="" required aria-invalid={invalid("category")}>
              <option value="" disabled>
                Select one
              </option>
              {categoryOptions.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </NativeSelect>
            <FieldError errors={[errors.category]} />
          </Field>
          <Field>
            <FieldLabel htmlFor="deliveryFormat" required>
              Delivery format
            </FieldLabel>
            <NativeSelect
              id="deliveryFormat"
              name="deliveryFormat"
              defaultValue=""
              required
              aria-invalid={invalid("deliveryFormat")}
            >
              <option value="" disabled>
                Select one
              </option>
              {DELIVERY_OPTIONS.map((o) => (
                // Key by label: several formats share the same enum bucket.
                <option key={o.label} value={o.value}>
                  {o.label}
                </option>
              ))}
            </NativeSelect>
            <FieldError errors={[errors.deliveryFormat]} />
          </Field>
        </FieldRow>

        <FieldRow columns={3}>
          <Field>
            <FieldLabel htmlFor="hours" required>
              CE hours
            </FieldLabel>
            <Input
              id="hours"
              name="hours"
              type="number"
              step="0.5"
              min="0.5"
              inputMode="decimal"
              className="tabular-nums"
              required
              aria-invalid={invalid("hours")}
            />
            <FieldError errors={[errors.hours]} />
          </Field>
          <Field>
            <FieldLabel htmlFor="completedAt" required>
              Completion date
            </FieldLabel>
            <Input id="completedAt" name="completedAt" type="date" required aria-invalid={invalid("completedAt")} />
            <FieldError errors={[errors.completedAt]} />
          </Field>
          <Field>
            <FieldLabel htmlFor="certNumber">
              Certificate number <span className="font-normal text-text-muted">(optional)</span>
            </FieldLabel>
            <Input id="certNumber" name="certNumber" mono aria-invalid={invalid("certNumber")} />
            <FieldError errors={[errors.certNumber]} />
          </Field>
        </FieldRow>
      </FieldGroup>

      <FormActions>
        <Button type="submit" disabled={isPending}>
          {isPending ? "Saving…" : "Save Certificate"}
        </Button>
        <ButtonLink href="/protrack/certificates">Cancel</ButtonLink>
      </FormActions>
    </form>
  );
}
