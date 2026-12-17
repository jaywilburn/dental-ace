"use client";

import * as React from "react";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "./select";

/*
  A form dropdown on shadcn's Select (./select.tsx), for the console and the
  role pickers. Drop-in for a native <select> in a server-action or GET form:

    <SelectField id="courseType" name="courseType" defaultValue={v}
      placeholder="Choose a subject" required options={...} />

  Posting: with a `name`, the value posts exactly as the native select's did.
  Radix itself rejects "" as an item value, so a selectable blank option
  ("All formats", "No board", value "") is mapped to an internal token and
  posted back as "" through a hidden input. A disabled blank option is a
  placeholder: pass `placeholder` instead.

  Not for the public attendee forms: those keep NativeSelect, which works on
  phones before any JavaScript loads.
*/

export type SelectOption = { value: string; label: React.ReactNode; disabled?: boolean };
export type SelectOptionGroup = { label: string; options: SelectOption[] };

const BLANK = "__blank__";
const toItem = (v: string) => (v === "" ? BLANK : v);
const fromItem = (v: string) => (v === BLANK ? "" : v);

type Props = {
  id?: string;
  name?: string;
  /** Uncontrolled starting value. "" (or undefined) shows the placeholder,
   *  or selects a blank option when the list has one. */
  defaultValue?: string;
  /** Controlled value; pair with onValueChange. */
  value?: string;
  onValueChange?: (value: string) => void;
  placeholder?: string;
  options?: SelectOption[];
  groups?: SelectOptionGroup[];
  required?: boolean;
  disabled?: boolean;
  /** "sm": the 34px size used by list filter bars. */
  size?: "sm" | "default";
  className?: string;
  /** Extra attribute for code that finds this control, e.g. data-role-select. */
  triggerProps?: Record<`data-${string}`, string>;
  "aria-invalid"?: boolean | "true" | "false";
  "aria-describedby"?: string;
  "aria-label"?: string;
  "aria-required"?: boolean;
};

export function SelectField({
  id,
  name,
  defaultValue,
  value: controlled,
  onValueChange,
  placeholder,
  options = [],
  groups,
  required,
  disabled,
  size = "default",
  className,
  triggerProps,
  ...aria
}: Props) {
  const all = groups ? groups.flatMap((g) => g.options) : options;
  const hasBlank = all.some((o) => o.value === "");
  const [inner, setInner] = React.useState(defaultValue ?? "");
  const requested = controlled ?? inner;
  // Match the native <select> this replaces: with no placeholder, a value
  // that is not in the list falls back to the first enabled option, which is
  // what the browser would have shown and posted. Without this a fresh draft
  // (defaultValue "") would post "" where it used to post the first choice.
  const current =
    placeholder !== undefined || all.some((o) => o.value === requested)
      ? requested
      : (all.find((o) => !o.disabled)?.value ?? "");

  // Radix shows the placeholder for value "". When the list has a real blank
  // option, "" means that option, so hand Radix its token instead.
  const radixValue = current === "" ? (hasBlank ? BLANK : "") : current;

  const handleChange = (v: string) => {
    const real = fromItem(v);
    if (controlled === undefined) setInner(real);
    onValueChange?.(real);
  };

  const renderOption = (o: SelectOption) => (
    <SelectItem key={o.value || BLANK} value={toItem(o.value)} disabled={o.disabled}>
      {o.label}
    </SelectItem>
  );

  return (
    <>
      <Select
        value={radixValue}
        onValueChange={handleChange}
        // With a blank option the hidden input below posts the value, since
        // Radix's own hidden <select> would post the token.
        name={hasBlank ? undefined : name}
        required={required}
        disabled={disabled}
      >
        <SelectTrigger
          id={id}
          size={size}
          className={className}
          aria-invalid={aria["aria-invalid"]}
          aria-describedby={aria["aria-describedby"]}
          aria-label={aria["aria-label"]}
          aria-required={aria["aria-required"] ?? required}
          {...triggerProps}
        >
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {groups
            ? groups.map((g) => (
                <SelectGroup key={g.label}>
                  <SelectLabel>{g.label}</SelectLabel>
                  {g.options.map(renderOption)}
                </SelectGroup>
              ))
            : options.map(renderOption)}
        </SelectContent>
      </Select>
      {hasBlank && name ? <input type="hidden" name={name} value={current} /> : null}
    </>
  );
}
