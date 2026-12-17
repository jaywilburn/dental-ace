/*
  Class string for wizard controls that cannot use components/ui directly
  (client islands such as counted-fields.tsx). It only tags the element with
  the shared form design; the look itself lives in app/forms.css, keyed off
  data-slot, so pair this with data-slot="input" | "textarea" | "select".

  Kept as an export so older call sites keep compiling; new code should use
  Input / Textarea / NativeSelect from components/ui.
*/
export const inputBase = "w-full";

/** Kept for compatibility: invalid styling now comes from aria-invalid="true". */
export const inputInvalid = "";
