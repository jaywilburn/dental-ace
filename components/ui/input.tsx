import { cn } from "@/lib/utils";

/*
  Text controls for the Juice form design (app/forms.css). Server-safe: plain
  elements with every native attribute passed through, so `name`,
  `defaultValue`, `required` and friends behave exactly as before.

  Set `aria-invalid` on a control the server rejected; that is what turns it
  red, and it is also what assistive tech announces.
*/

export function Input({
  mono,
  compact,
  className,
  ...props
}: React.ComponentProps<"input"> & {
  /** JetBrains Mono, for IDs and codes such as ACE-LEG-00023. */
  mono?: boolean;
  /** 32px tall, to sit beside size="sm" buttons in a dense row. */
  compact?: boolean;
}) {
  return (
    <input
      data-slot="input"
      data-mono={mono || undefined}
      data-size={compact ? "sm" : undefined}
      className={className}
      {...props}
    />
  );
}

export function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return <textarea data-slot="textarea" className={className} {...props} />;
}

/**
 * A native <select> with the design's chevron. Kept native (not shadcn's Radix
 * Select) so the value posts with the form before any JavaScript loads.
 */
export function NativeSelect({
  wrapperClassName,
  className,
  children,
  ...props
}: React.ComponentProps<"select"> & { wrapperClassName?: string }) {
  return (
    <span data-slot="select-wrap" className={wrapperClassName}>
      <select data-slot="select" className={className} {...props}>
        {children}
      </select>
      {props.multiple ? null : (
        <svg
          data-slot="select-chevron"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      )}
    </span>
  );
}

/** Bare styled checkbox, for a checkbox that is not on its own row. */
export function Checkbox({ className, ...props }: Omit<React.ComponentProps<"input">, "type">) {
  return <input type="checkbox" data-slot="checkbox" className={className} {...props} />;
}

/** Bare styled radio. */
export function Radio({ className, ...props }: Omit<React.ComponentProps<"input">, "type">) {
  return <input type="radio" data-slot="radio" className={className} {...props} />;
}

/**
 * One checkbox on its own light row, the whole row clickable:
 *   <CheckboxRow name="notify" defaultChecked description="...">Email the provider</CheckboxRow>
 */
export function CheckboxRow({
  children,
  description,
  className,
  rowClassName,
  ...props
}: Omit<React.ComponentProps<"input">, "type" | "children"> & {
  children: React.ReactNode;
  description?: React.ReactNode;
  rowClassName?: string;
}) {
  return (
    <label data-slot="checkbox-row" className={rowClassName}>
      <input type="checkbox" data-slot="checkbox" className={className} {...props} />
      <span data-slot="checkbox-text">
        <span>{children}</span>
        {description ? <span data-slot="field-description">{description}</span> : null}
      </span>
    </label>
  );
}

/** Grid of option boxes. Put it inside a FieldSet with a FieldLegend. */
export function ChoiceGrid({
  columns,
  className,
  ...props
}: React.ComponentProps<"div"> & { columns?: 1 | 2 | 3 }) {
  return (
    <div
      data-slot="choice-grid"
      data-columns={columns && columns !== 2 ? String(columns) : undefined}
      className={className}
      {...props}
    />
  );
}

/**
 * One option box holding a radio (default) or checkbox. The box outlines in
 * navy when its input is checked (CSS :has), so no client state is needed.
 */
export function Choice({
  type = "radio",
  children,
  description,
  className,
  boxClassName,
  ...props
}: Omit<React.ComponentProps<"input">, "type" | "children"> & {
  type?: "radio" | "checkbox";
  children: React.ReactNode;
  description?: React.ReactNode;
  boxClassName?: string;
}) {
  return (
    <label data-slot="choice" className={boxClassName}>
      <input
        type={type}
        data-slot={type === "radio" ? "radio" : "checkbox"}
        className={cn(className)}
        {...props}
      />
      <span data-slot="choice-text">
        <span>{children}</span>
        {description ? <span data-slot="field-description">{description}</span> : null}
      </span>
    </label>
  );
}
