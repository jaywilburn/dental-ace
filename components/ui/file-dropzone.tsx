"use client";

import { useState } from "react";

/*
  The dashed upload strip from the Juice form design (app/forms.css). Wraps a
  real <input type="file" name=...>, so the file still posts with the form;
  the only client state is showing the chosen file's name. The input sits
  inside the label so keyboard focus highlights the strip (:focus-within).
*/

export function FileDropzone({
  id,
  title,
  meta,
  invalid,
  onChange,
  ...props
}: Omit<React.ComponentProps<"input">, "type" | "title"> & {
  id: string;
  /** e.g. "Upload signed approval letter" */
  title: string;
  /** e.g. "PDF up to 10 MB" */
  meta?: string;
  invalid?: boolean;
}) {
  const [picked, setPicked] = useState<{ name: string; kb: number } | null>(null);
  // Highlight while a file is dragged over. Only the look: whether a drop is
  // accepted is up to the caller (e.g. cert-upload-form's onDrop wrapper).
  const [dragging, setDragging] = useState(false);

  return (
    <label
      htmlFor={id}
      data-slot="dropzone"
      aria-invalid={invalid || undefined}
      data-dragging={dragging || undefined}
      onDragEnter={() => setDragging(true)}
      onDragOver={() => setDragging(true)}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={() => setDragging(false)}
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
          <span data-slot="dropzone-action">{picked ? picked.name : title}</span>
          {picked ? (
            <span data-slot="dropzone-meta">{picked.kb.toLocaleString()} KB ready to upload</span>
          ) : meta ? (
            <span data-slot="dropzone-meta">{meta}</span>
          ) : null}
        </span>
      </span>
      <span data-slot="dropzone-browse" aria-hidden="true">
        {picked ? "Change file" : "Choose file"}
      </span>
      <input
        id={id}
        type="file"
        data-slot="dropzone-input"
        aria-invalid={invalid || undefined}
        onChange={(e) => {
          const file = e.currentTarget.files?.[0];
          setPicked(file ? { name: file.name, kb: Math.max(1, Math.round(file.size / 1024)) } : null);
          onChange?.(e);
        }}
        {...props}
      />
    </label>
  );
}
