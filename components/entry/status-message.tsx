"use client";

import { useState } from "react";

/*
  The status banner from the sign-in design: gold rule and check for good
  news ("Your email is confirmed"), red rule and alert icon for a problem.
  Dismissible; the message comes from the URL, so it is gone on the next load.
*/
export function StatusMessage({
  tone = "info",
  children,
}: {
  tone?: "info" | "error";
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(true);
  if (!open) return null;
  const isError = tone === "error";

  return (
    <div
      className="entry-status"
      data-tone={isError ? "error" : undefined}
      role={isError ? "alert" : "status"}
      aria-live={isError ? undefined : "polite"}
    >
      <svg
        className="entry-status-icon"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="9" />
        {isError ? (
          <>
            <line x1="12" y1="8" x2="12" y2="12" />
            <line x1="12" y1="16" x2="12.01" y2="16" />
          </>
        ) : (
          <polyline points="9 12.5 11 14.5 15.5 10" />
        )}
      </svg>
      <span className="entry-status-text">{children}</span>
      <button
        type="button"
        className="entry-status-dismiss"
        aria-label="Dismiss message"
        onClick={() => setOpen(false)}
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <line x1="18" y1="6" x2="6" y2="18" />
          <line x1="6" y1="6" x2="18" y2="18" />
        </svg>
      </button>
    </div>
  );
}
