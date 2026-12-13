import { z } from "zod";
import { attendeeEmailSchema, flattenFieldErrors } from "@/lib/attend/schemas";
import { isCourseClosed } from "@/lib/courses/course-open";

/*
  Pure rules for the "certificates unavailable" path. When a provider's
  cert_balance is 0, the attendee link used to show a dead end and record
  nothing, so neither the provider nor AADB knew students were being turned
  away (Airway Circle, July to November 2026). Now the page alerts AADB and the
  provider once a day per company, and the student can leave a name and email
  to get the link again once certificates are added. No DB, no server-only.
*/

/** notification_log kind for the once-a-day blocked-link alert. */
export const BLOCKED_ALERT_KIND = "cert_link_blocked";

/** Dedupe key for the blocked-link alert: one per company per UTC day. */
export function blockedAlertKey(companyId: string, now: Date) {
  return {
    companyId,
    kind: BLOCKED_ALERT_KIND,
    refId: companyId,
    periodKey: now.toISOString().slice(0, 10),
  };
}

export const waitlistFormSchema = z.object({
  token: z.guid(),
  kind: z.enum(["course", "event"]),
  attendeeName: z.string().trim().min(2, "Please enter your full name").max(200, "Name is too long"),
  attendeeEmail: attendeeEmailSchema.transform((e) => e.toLowerCase()),
});

export type WaitlistForm = z.infer<typeof waitlistFormSchema>;

export function parseWaitlistForm(
  input: unknown,
): { ok: true; data: WaitlistForm } | { ok: false; fieldErrors: Record<string, string[]> } {
  const parsed = waitlistFormSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: flattenFieldErrors(parsed.error) };
  return { ok: true, data: parsed.data };
}

export type WaitlistLinkState =
  | { kind: "course"; expiresAt: Date; retiredAt: Date | null }
  | { kind: "event"; status: string; expiresAt: Date | null };

/** Whether the course or event link would still accept a claim once the
 *  balance is topped up. Mirrors the checks on the two attendee pages. */
export function isWaitlistLinkOpen(link: WaitlistLinkState, now: Date = new Date()): boolean {
  if (link.kind === "course") return !isCourseClosed(link, now);
  return link.status === "APPROVED" && link.expiresAt !== null && link.expiresAt >= now;
}

export function waitlistLinkUrl(baseUrl: string, kind: "course" | "event", token: string): string {
  const base = baseUrl.replace(/\/+$/, "");
  return kind === "course" ? `${base}/attend/${token}` : `${base}/attend/event/${token}`;
}

/** Company account holders plus the AADB ops list, without case-insensitive repeats. */
export function mergeRecipients(companyEmails: string[], opsEmails: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const e of [...companyEmails, ...opsEmails]) {
    const key = e.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(e.trim());
  }
  return out;
}
