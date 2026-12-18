"use client";

import { useId, useRef, useState } from "react";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import {
  FIELD_RULES,
  validateUpload,
  type AttachmentField,
} from "@/lib/forms/application/upload-schema";

/*
  Client uploader for a single application attachment. Posts the file straight
  to /api/uploads/draft-attachment, which persists the fileRef into the draft's
  applicationData. Because the upload is saved server-side immediately, the
  surrounding step form needs no hidden field; it just advances on Next.
  Styled as the shared dropzone (app/forms.css).
*/

type Status = "idle" | "uploading" | "done" | "error";

export function FileUploadField({
  applicationId,
  field,
  label,
  required,
  existingFilename,
}: {
  applicationId: string;
  field: AttachmentField;
  label: string;
  required?: boolean;
  existingFilename?: string;
}) {
  const rule = FIELD_RULES[field];
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<Status>(existingFilename ? "done" : "idle");
  const [filename, setFilename] = useState<string | undefined>(existingFilename);
  const [error, setError] = useState<string | null>(null);

  async function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    const clientError = validateUpload(field, { type: file.type, size: file.size });
    if (clientError) {
      setStatus("error");
      setError(clientError);
      if (inputRef.current) inputRef.current.value = "";
      return;
    }

    setStatus("uploading");
    setError(null);

    const body = new FormData();
    body.set("applicationId", applicationId);
    body.set("field", field);
    body.set("file", file);

    try {
      const res = await fetch("/api/uploads/draft-attachment", { method: "POST", body });
      const json = (await res.json()) as
        | { ok: true; fileRef: { filename: string } }
        | { ok: false; error: string };
      if (!res.ok || !json.ok) {
        const msg = "error" in json ? json.error : "Upload failed.";
        setStatus("error");
        setError(msg);
        return;
      }
      setStatus("done");
      setFilename(json.fileRef.filename);
    } catch {
      setStatus("error");
      setError("Upload failed. Check your connection and try again.");
    } finally {
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  const browseLabel =
    status === "uploading" ? "Uploading…" : filename ? "Replace file" : "Choose file";

  return (
    <Field>
      <FieldLabel htmlFor={inputId} required={required}>
        {label}
      </FieldLabel>

      {/* The dropzone look from app/forms.css (same data-slots as
          components/ui/file-dropzone.tsx); the input sits inside the label so
          keyboard focus highlights the strip. */}
      <label
        htmlFor={inputId}
        data-slot="dropzone"
        aria-invalid={status === "error" || undefined}
        aria-disabled={status === "uploading" || undefined}
      >
        <span data-slot="dropzone-left">
          <span data-slot="dropzone-icon" aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="17 8 12 3 7 8" />
              <line x1="12" y1="3" x2="12" y2="15" />
            </svg>
          </span>
          <span data-slot="dropzone-copy">
            <span data-slot="dropzone-action">
              {status === "done" && filename
                ? `✓ ${filename}`
                : status === "uploading"
                  ? "Uploading…"
                  : "No file selected"}
            </span>
            <span data-slot="dropzone-meta">{rule.allowed}</span>
          </span>
        </span>
        <span data-slot="dropzone-browse" aria-hidden="true">
          {browseLabel}
        </span>
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          data-slot="dropzone-input"
          accept={rule.accept}
          onChange={handleChange}
          disabled={status === "uploading"}
          aria-invalid={status === "error" || undefined}
          aria-describedby={error ? `${inputId}-error` : undefined}
        />
      </label>

      <FieldError id={`${inputId}-error`}>{error}</FieldError>
    </Field>
  );
}
