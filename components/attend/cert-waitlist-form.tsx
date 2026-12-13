"use client";

import { useState } from "react";
import { joinCertWaitlist, type JoinWaitlistResult } from "@/lib/attend/cert-waitlist-actions";
import { EmailField } from "@/components/attend/email-field";
import { FieldError } from "@/components/attend/form-errors";

/*
  Shown on a course or event attendee link while the provider has no
  certificates. Instead of a dead end, the student leaves a name and email and
  is emailed the same link once the provider adds certificates
  (lib/attend/cert-waitlist.ts). The provider and AADB are alerted separately
  when the page is viewed.
*/
export function CertWaitlistForm({ token, kind }: { token: string; kind: "course" | "event" }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<JoinWaitlistResult | null>(null);
  const fieldErrors = result?.status === "invalid" ? result.fieldErrors : {};

  if (result?.status === "joined") {
    return (
      <p role="status" className="mt-5 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-3 text-sm text-emerald-900">
        Thanks. We will email {email.trim()} as soon as certificates are available.
      </p>
    );
  }
  if (result?.status === "available") {
    return (
      <p role="status" className="mt-5 text-sm text-slate-700">
        Good news: certificates are available again.{" "}
        <button type="button" onClick={() => window.location.reload()} className="font-medium text-ace-dark underline">
          Reload this page
        </button>{" "}
        to continue.
      </p>
    );
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      setResult(await joinCertWaitlist({ token, kind, attendeeName: name, attendeeEmail: email }));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="mt-5 space-y-3 text-left" noValidate>
      <p className="text-sm text-slate-700">Leave your name and email and we will send you this link when certificates are available.</p>
      <div className="text-sm">
        <label className="block">
          <span className="text-slate-700">Full name</span>
          <input
            type="text"
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-invalid={fieldErrors.attendeeName ? true : undefined}
            className={`mt-1 w-full rounded-md border px-3 py-2 text-sm ${fieldErrors.attendeeName ? "border-red-400" : "border-slate-300"}`}
          />
        </label>
        <FieldError messages={fieldErrors.attendeeName} />
      </div>
      <EmailField value={email} onChange={setEmail} error={fieldErrors.attendeeEmail} />
      {result?.status === "closed" ? (
        <p role="alert" className="text-xs text-red-600">This link is no longer accepting certificate claims.</p>
      ) : null}
      {result?.status === "full" ? (
        <p role="alert" className="text-xs text-red-600">
          The waiting list for this provider is full. Please contact the course provider directly.
        </p>
      ) : null}
      {result?.status === "rate_limited" ? (
        <p role="alert" className="text-xs text-red-600">Too many tries. Please wait a few minutes and try again.</p>
      ) : null}
      <button
        type="submit"
        disabled={submitting}
        className="min-h-11 w-full rounded-md bg-navy px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
      >
        {submitting ? "Saving..." : "Email me when it's available"}
      </button>
    </form>
  );
}
