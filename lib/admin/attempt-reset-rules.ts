import { z } from "zod";
import { MAX_ATTEMPTS } from "@/lib/attend/lockout";

/*
  Pure validation + grouping for the admin "Reset attempts" control. No DB, no
  server-only: unit-tested directly (mirrors course-retire-rules.ts). The server
  action (attempt-reset.ts) applies the parsed result under the company row lock;
  the page (app/admin/attempts) lists what lockedOutAttendees returns.

  An attendee is identified the way the attendee actions identify them: a
  course or an event, plus the lowercased email (lib/attend/lockout.ts).
*/

export const RESET_REASON_MAX = 500;

export const ATTEMPT_SCOPES = ["course", "event"] as const;
export type AttemptScope = (typeof ATTEMPT_SCOPES)[number];

export const resetAttemptsFormSchema = z.object({
  scope: z.enum(ATTEMPT_SCOPES),
  targetId: z.string().uuid(),
  // Lowercased like the stored rows (the attendee actions store email lowercased).
  attendeeEmail: z.string().trim().toLowerCase().email(),
  // Required: the reason is the only record of WHY an attendee got a third try.
  reason: z
    .string()
    .trim()
    .min(1, "Enter a reason for resetting this attendee's attempts.")
    .max(RESET_REASON_MAX, `Keep the reason under ${RESET_REASON_MAX} characters.`),
});
export type ResetAttemptsForm = z.infer<typeof resetAttemptsFormSchema>;

export type ResetAttemptsParse =
  | { ok: true; data: ResetAttemptsForm }
  | { ok: false; error: string };

export function parseResetAttemptsForm(input: {
  scope: unknown;
  targetId: unknown;
  attendeeEmail: unknown;
  reason: unknown;
}): ResetAttemptsParse {
  const parsed = resetAttemptsFormSchema.safeParse(input);
  if (parsed.success) return { ok: true, data: parsed.data };
  // The hidden fields only fail on a tampered form; name the reason problem
  // when that is what failed.
  const reasonIssue = parsed.error.issues.find((i) => i.path[0] === "reason");
  return { ok: false, error: reasonIssue?.message ?? "Invalid reset request." };
}

/** One attempt row, as the page loads it (only rows not yet reset). */
export type AttemptRow = {
  courseId: string | null;
  eventId: string | null;
  attendeeEmail: string;
  attendeeName: string;
  passed: boolean;
  issuedAt: Date;
};

export type LockedOutAttendee = {
  scope: AttemptScope;
  targetId: string;
  attendeeEmail: string;
  /** The name on the latest failed attempt. */
  attendeeName: string;
  failedCount: number;
  lastAttemptAt: Date;
};

/**
 * Groups un-reset attempt rows by (course or event, lowercased email) and keeps
 * the identities the attendee form would refuse: no pass and at least
 * MAX_ATTEMPTS failures. Same rule as decideAttempt, so the page lists exactly
 * the attendees who see "No attempts remaining". Newest lockout first.
 */
export function lockedOutAttendees(rows: AttemptRow[]): LockedOutAttendee[] {
  const groups = new Map<string, LockedOutAttendee>();
  const passedKeys = new Set<string>();
  for (const row of rows) {
    const scope: AttemptScope | null = row.eventId ? "event" : row.courseId ? "course" : null;
    const targetId = row.eventId ?? row.courseId;
    if (!scope || !targetId) continue;
    const email = row.attendeeEmail.toLowerCase();
    const key = `${scope}:${targetId}:${email}`;
    let g = groups.get(key);
    if (!g) {
      g = {
        scope,
        targetId,
        attendeeEmail: email,
        attendeeName: row.attendeeName,
        failedCount: 0,
        lastAttemptAt: row.issuedAt,
      };
      groups.set(key, g);
    }
    if (row.passed) {
      passedKeys.add(key);
      continue;
    }
    g.failedCount += 1;
    if (row.issuedAt >= g.lastAttemptAt) {
      g.lastAttemptAt = row.issuedAt;
      g.attendeeName = row.attendeeName;
    }
  }
  return [...groups.entries()]
    .filter(([key, g]) => !passedKeys.has(key) && g.failedCount >= MAX_ATTEMPTS)
    .map(([, g]) => g)
    .sort((a, b) => b.lastAttemptAt.getTime() - a.lastAttemptAt.getTime());
}
