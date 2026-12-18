/*
  Pure attempt/retake/lockout decision. An attendee gets MAX_ATTEMPTS tries per
  course or event (the original plus two retakes), then is locked out until an
  AADB admin resets them at /admin/attempts. Identity is (course_id or event_id
  + lowercased email); the caller supplies the counts.

  MAX_ATTEMPTS was 2 (one retake, per the SOW/PRD) until December 2026, when the
  client asked for more tries. 3 is a documented deviation from the SOW. Keep a
  limit: the quiz is 5 questions with a 3-of-5 pass, so unlimited tries would let
  anyone guess their way to a certificate.
*/

export const MAX_ATTEMPTS = 3; // original + two retakes

export type PriorAttempts = {
  passedExists: boolean;
  failedCount: number;
};

export type AttemptDecision =
  | { kind: "already_certified" }
  | { kind: "locked_out" }
  /** retakesLeftIfFailed: tries still available if THIS attempt fails (0 = final). */
  | { kind: "allowed"; isFinalAttempt: boolean; retakesLeftIfFailed: number };

export function decideAttempt(prior: PriorAttempts): AttemptDecision {
  if (prior.passedExists) return { kind: "already_certified" };
  if (prior.failedCount >= MAX_ATTEMPTS) return { kind: "locked_out" };
  const retakesLeftIfFailed = MAX_ATTEMPTS - prior.failedCount - 1;
  return { kind: "allowed", isFinalAttempt: retakesLeftIfFailed === 0, retakesLeftIfFailed };
}

/** Attendee-facing copy for the "N attempts" notice shown before the quiz. */
export const ATTEMPTS_NOTICE = `You get ${MAX_ATTEMPTS} attempts to pass this quiz.`;

export function retakesLeftText(n: number): string {
  return n === 1 ? "You can retake the quiz 1 more time." : `You can retake the quiz ${n} more times.`;
}

/*
  Who a locked-out attendee should contact. Only AADB admins can reset attempts
  (/admin/attempts); providers and event hosts cannot, so never send attendees
  to them. AADB is also emailed on every lockout (lib/attend/lockout-notify.ts).
*/
export const ATTEMPTS_CONTACT_EMAIL = "info@dentalace.org";

export function lockedOutText(kind: "course" | "event"): string {
  return `You have used all ${MAX_ATTEMPTS} attempts for this ${kind}. If you need another attempt, email AADB at ${ATTEMPTS_CONTACT_EMAIL}.`;
}
