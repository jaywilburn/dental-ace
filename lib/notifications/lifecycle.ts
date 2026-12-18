/*
  Pure decision logic for the Dental ACE lifecycle cron. No DB, no server-only —
  unit-tested directly. The cron wires these to Prisma + the notification_log
  dedupe store.
*/

const DAY_MS = 24 * 60 * 60 * 1000;

/** Whole days from `now` until `date`, rounded up. Past dates go negative. */
export function daysUntil(date: Date, now: Date): number {
  return Math.ceil((date.getTime() - now.getTime()) / DAY_MS);
}

/** Which course-expiry thresholds apply. d60 at <=60 days; d30 also at <=30. */
export function dueCourseReminders(days: number): ("d60" | "d30")[] {
  if (days > 60) return [];
  if (days > 30) return ["d60"];
  return ["d60", "d30"];
}

export type BalanceAlert = "exhausted" | "low";

/** Mutually-exclusive cert-balance alert classification. */
export function balanceAlertKind(certBalance: number, threshold: number): BalanceAlert | null {
  if (certBalance <= 0) return "exhausted";
  if (certBalance <= threshold) return "low";
  return null;
}

/**
 * Which alert a certificate issue just triggered, given the balance it left
 * behind. Issuing lowers the balance by exactly 1 under the company row lock,
 * so on the way down the balance equals the threshold once and equals zero
 * once: each run-down alerts once per line, with no cooldown to consult, and a
 * top-up followed by a second run-down alerts again. A drop that skips the
 * exact value (an admin removing certificates) is left to the daily reminder.
 */
export function balanceCrossing(balanceAfter: number, threshold: number): BalanceAlert | null {
  if (balanceAfter <= 0) return "exhausted";
  if (balanceAfter === threshold) return "low";
  return null;
}

/** Rolling cooldown: true if never sent or the last send is at least cooldownDays old. */
export function isCooldownElapsed(
  lastSentAt: Date | null,
  now: Date,
  cooldownDays: number,
): boolean {
  if (!lastSentAt) return true;
  return now.getTime() - lastSentAt.getTime() >= cooldownDays * DAY_MS;
}
