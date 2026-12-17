import { cn } from "@/lib/utils";

/*
  Form field structure, following shadcn/ui's Field API (Field, FieldLabel,
  FieldDescription, FieldError, FieldGroup, FieldSet, FieldLegend) so anyone
  who knows shadcn can read these forms. Written by hand rather than with
  `shadcn add`: CLAUDE.md forbids `shadcn init`, and these must stay server
  components with no Radix dependency, because almost every form here posts to
  a server action and the attendee forms have to work before any JS loads.

  Looks come from app/forms.css (the Juice form design), keyed off data-slot.
*/

/** Vertical stack of fields with the design's 22px rhythm. */
export function FieldGroup({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="field-group" className={className} {...props} />;
}

/** Two (or three) fields side by side; collapses to one column on phones. */
export function FieldRow({
  columns,
  className,
  ...props
}: React.ComponentProps<"div"> & { columns?: 2 | 3 }) {
  return (
    <div
      data-slot="field-row"
      data-columns={columns === 3 ? "3" : undefined}
      className={className}
      {...props}
    />
  );
}

/** One label + control + hint/error. Pass `invalid` to flag the whole field. */
export function Field({
  invalid,
  className,
  ...props
}: React.ComponentProps<"div"> & { invalid?: boolean }) {
  return (
    <div
      data-slot="field"
      data-invalid={invalid || undefined}
      className={className}
      {...props}
    />
  );
}

export function FieldLabel({
  required,
  children,
  className,
  ...props
}: React.ComponentProps<"label"> & { required?: boolean }) {
  return (
    <label data-slot="field-label" className={className} {...props}>
      {children}
      {required ? <RequiredMark /> : null}
    </label>
  );
}

/** The wine-coloured star. Hidden from screen readers: the control's own
 *  `required` (or aria-required) attribute is what they announce. */
export function RequiredMark() {
  return (
    <span data-slot="field-required" aria-hidden="true">
      *
    </span>
  );
}

/** Group of related controls (a radio set, a checkbox set). */
export function FieldSet({ className, ...props }: React.ComponentProps<"fieldset">) {
  return <fieldset data-slot="field-set" className={className} {...props} />;
}

export function FieldLegend({
  required,
  variant,
  children,
  className,
  ...props
}: React.ComponentProps<"legend"> & {
  required?: boolean;
  /** "question": a quiz or survey question the person answers, set in the
   *  darker 13.5px body type rather than the small grey label type. */
  variant?: "label" | "question";
}) {
  return (
    <legend
      data-slot="field-legend"
      data-variant={variant === "question" ? "question" : undefined}
      className={className}
      {...props}
    >
      {children}
      {required ? <RequiredMark /> : null}
    </legend>
  );
}

/** Muted hint under (or inside) a field. */
export function FieldDescription({ className, ...props }: React.ComponentProps<"p">) {
  return <p data-slot="field-description" className={cn("text-pretty", className)} {...props} />;
}

/**
 * Red message with the alert icon. Renders nothing when there is nothing to
 * say, so it can sit in the markup unconditionally:
 *   <FieldError errors={errors.courseTitle} />
 */
export function FieldError({
  errors,
  children,
  className,
  ...props
}: React.ComponentProps<"p"> & { errors?: readonly (string | undefined | null)[] }) {
  const messages = (errors ?? []).filter(Boolean) as string[];
  const content = children ?? (messages.length ? messages.join(" ") : null);
  if (!content) return null;
  return (
    <p data-slot="field-error" className={className} {...props}>
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="9" />
        <line x1="12" y1="8" x2="12" y2="12" />
        <line x1="12" y1="16" x2="12.01" y2="16" />
      </svg>
      <span>{content}</span>
    </p>
  );
}
