"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";

/*
  Password field with the show/hide toggle from the approved sign-in design.
  Still a plain <input name=...> inside the form, so it posts exactly as
  before; the toggle only flips type between "password" and "text".
*/
export function PasswordInput(props: Omit<React.ComponentProps<typeof Input>, "type">) {
  const [shown, setShown] = useState(false);
  return (
    <div className="entry-password">
      <Input {...props} type={shown ? "text" : "password"} />
      <button
        type="button"
        className="entry-password-toggle"
        aria-label={shown ? "Hide password" : "Show password"}
        aria-pressed={shown}
        aria-controls={props.id}
        onClick={() => setShown((s) => !s)}
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6z" />
          <circle cx="12" cy="12" r="3" />
          {shown ? <line x1="4" y1="4" x2="20" y2="20" /> : null}
        </svg>
      </button>
    </div>
  );
}
