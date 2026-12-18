import { Button, ButtonLink, FormActions } from "@/components/ui/button";
import { Field, RequiredMark } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select-field";

/*
  The application and event wizards' form primitives. They keep their old names
  and props so the ~25 wizard step pages did not need rewriting, but they now
  render components/ui (the Juice form design, app/forms.css). Pure
  server-rendered tags; no client state.

  Fields with a character limit use CountedTextarea from ./counted-fields
  instead of FormTextarea, so the provider can see how close they are to the cap
  before the server rejects the step.
*/

export function FormLabel({
  children,
  hint,
  required,
  htmlFor,
}: {
  children: React.ReactNode;
  hint?: string;
  required?: boolean;
  /** The control's id, so clicking the label focuses it and AT reads it. */
  htmlFor?: string;
}) {
  return (
    <label data-slot="field-label" htmlFor={htmlFor}>
      {children}
      {required ? <RequiredMark /> : null}
      {hint ? (
        <span data-slot="field-description" className="ml-2 inline">
          {hint}
        </span>
      ) : null}
    </label>
  );
}

export function FormInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <Input {...props} />;
}

export function FormTextarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <Textarea {...props} />;
}

/** A wizard dropdown, on shadcn's Select (components/ui/select-field.tsx). */
export function FormSelect({
  options,
  id,
  name,
  defaultValue,
  required,
  disabled,
  ...aria
}: {
  options: readonly string[];
  id?: string;
  name?: string;
  defaultValue?: string;
  required?: boolean;
  disabled?: boolean;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
}) {
  return (
    <SelectField
      id={id}
      name={name}
      defaultValue={defaultValue}
      required={required}
      disabled={disabled}
      options={options.map((opt) => ({ value: opt, label: opt }))}
      {...aria}
    />
  );
}

export function FormCard({
  title,
  action,
  children,
}: {
  title: string;
  /** Optional control on the right of the title row (e.g. a Remove button). */
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-[4px] border border-[var(--f-border)] bg-white">
      <div className="flex items-center justify-between gap-3 border-b border-[var(--f-rule)] px-5 py-3">
        <h3 className="text-[13.5px] font-semibold text-[var(--f-ink)]">{title}</h3>
        {action}
      </div>
      <div data-slot="field-row" className="p-5" style={{ rowGap: 22 }}>
        {children}
      </div>
    </section>
  );
}

export function FormField({
  children,
  fullWidth,
}: {
  children: React.ReactNode;
  fullWidth?: boolean;
}) {
  return <Field className={fullWidth ? "col-span-full" : undefined}>{children}</Field>;
}

/** Banner shown when a step's server-side validation rejects the submission. */
export function FormErrorBanner({ detail }: { detail?: string }) {
  return (
    <div
      role="alert"
      className="mb-5 rounded-[4px] border border-[var(--f-error-border)] bg-[var(--f-error-bg)] px-4 py-3 text-[13px] text-[var(--f-error)]"
    >
      <p className="font-semibold">This step could not be saved.</p>
      <p>
        {detail ??
          "Check that every required field is filled in and meets the minimum length, then try again."}
      </p>
    </div>
  );
}

export function FormNav({
  back,
  nextLabel,
}: {
  back?: { href: string; label: string };
  nextLabel: string;
}) {
  return (
    <FormActions align="between" className="mt-6">
      {back ? <ButtonLink href={back.href}>← {back.label}</ButtonLink> : <span />}
      <Button type="submit">{nextLabel} →</Button>
    </FormActions>
  );
}
