import Link from "next/link";

/*
  Form buttons from the Juice form design (app/forms.css): 38px, navy primary,
  outlined secondary, red-outlined critical. The console's compact 30px `.btn`
  (app/portal-ui.css) stays for table and toolbar actions; this is for the
  submit row of a form.
*/

type Variant = "primary" | "secondary" | "critical" | "approve";
type Size = "md" | "sm";

export function Button({
  variant = "primary",
  size = "md",
  type = "button",
  ...props
}: React.ComponentProps<"button"> & { variant?: Variant; size?: Size }) {
  return (
    <button
      data-slot="button"
      data-variant={variant}
      data-size={size === "sm" ? "sm" : undefined}
      type={type}
      {...props}
    />
  );
}

/** A link that looks like a form button (Cancel, Back). */
export function ButtonLink({
  variant = "secondary",
  size = "md",
  ...props
}: React.ComponentProps<typeof Link> & { variant?: Variant; size?: Size }) {
  return (
    <Link
      data-slot="button"
      data-variant={variant}
      data-size={size === "sm" ? "sm" : undefined}
      {...props}
    />
  );
}

/**
 * The submit row: a rule above, then the buttons. `divider={false}` drops the
 * rule for short inline forms; `align` moves the buttons right or apart.
 */
export function FormActions({
  divider = true,
  align,
  className,
  ...props
}: React.ComponentProps<"div"> & { divider?: boolean; align?: "start" | "end" | "between" }) {
  return (
    <div
      data-slot="form-actions"
      data-divider={divider ? undefined : "false"}
      data-align={align && align !== "start" ? align : undefined}
      className={className}
      {...props}
    />
  );
}
