"use client";

import { useId, useState } from "react";
import { suggestEmailFix } from "@/lib/attend/email-typo";
import { FieldError } from "@/components/attend/form-errors";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

/*
  Email input for the public attendee forms (course + event). On blur it checks
  the address for a likely typo ("gmail.con", "gmial.com") and offers a one-tap
  fix. The server independently rejects non-existent TLDs (attendeeEmailSchema);
  when that error comes back, the same fix button shows under it.
  Styled with the shared form design (components/ui + app/forms.css).
*/
export function EmailField({
  value,
  onChange,
  error,
}: {
  value: string;
  onChange: (v: string) => void;
  error?: string[];
}) {
  const inputId = useId();
  const hintId = useId();
  // Suggestion captured on blur; cleared as soon as the attendee edits.
  const [blurHint, setBlurHint] = useState<string | null>(null);
  const suggestion = blurHint ?? (error ? suggestEmailFix(value) : null);

  return (
    <Field>
      <FieldLabel htmlFor={inputId}>Email</FieldLabel>
      <Input
        id={inputId}
        type="email"
        autoComplete="email"
        value={value}
        onChange={(e) => {
          setBlurHint(null);
          onChange(e.target.value);
        }}
        onBlur={() => setBlurHint(suggestEmailFix(value))}
        aria-invalid={error ? true : undefined}
        aria-describedby={hintId}
      />
      <FieldError messages={error} />
      <div id={hintId} aria-live="polite">
        {suggestion && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[4px] border border-ace-light bg-ace-bg px-3 py-2 text-xs text-slate-700">
            {/* The server error already reads "Did you mean ...?"; avoid saying it twice. */}
            {!error && (
              <span className="break-all">
                Did you mean <span className="font-medium text-slate-900">{suggestion}</span>?
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                setBlurHint(null);
                onChange(suggestion);
              }}
              className="break-all py-1 text-left font-medium text-ace-dark underline underline-offset-2 hover:no-underline"
            >
              {error ? `Use ${suggestion}` : "Use this address"}
            </button>
          </div>
        )}
      </div>
    </Field>
  );
}
