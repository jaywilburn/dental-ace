import "server-only";
import { prisma } from "@/lib/prisma";
import type { QuizQuestion } from "@/lib/forms/application/schemas";
import { scoreQuiz, type AttendeeAnswer } from "@/lib/attend/scoring";
import { emailIs } from "@/lib/attend/email-match";
import { decideAttempt } from "@/lib/attend/lockout";
import { notifyAttendeeLockedOut } from "@/lib/attend/lockout-notify";
import { issueCertificateTx, CertBalanceExhaustedError, CourseRetiredError } from "@/lib/attend/issue";
import { queueBalanceCrossingAlert } from "@/lib/notifications/balance-alerts-live";
import type { BalanceAlert } from "@/lib/notifications/lifecycle";

/*
  The one path that grades a single-course quiz, counts attempts and issues the
  certificate. The public attendee page (lib/attend/actions.ts) and the provider
  API both call it, so the rules cannot drift apart. Callers validate the input
  and check the course is open first, then render, store and email the
  certificate afterwards (lib/attend/course-delivery.ts).

  Everything that decides the outcome is read under the company row lock, and a
  failed attempt is written in that same transaction. A course belongs to one
  company, so parallel submits queue on the lock: they can neither issue twice
  nor get past the attempt limit.
*/

export type AttemptCourse = {
  id: string;
  companyId: string;
  courseIdNumber: string;
  attendeeLinkToken: string;
  company: { name: string };
  application: {
    courseTitle: string | null;
    ceHours: unknown;
    courseType: string | null;
    deliveryMethod: string | null;
  };
};

export type AttemptAttendee = {
  name: string;
  /** As entered. Lowercased only for storage and matching, never as a recipient. */
  email: string;
  licenseNumber: string | null;
  licenseType: string | null;
  licenseStates: string[];
};

export type CourseAttemptInput = {
  course: AttemptCourse;
  attendee: AttemptAttendee;
  questions: QuizQuestion[];
  answers: AttendeeAnswer[];
  courseFormat: string;
  completedAt: Date;
  /** Set only for the provider API: its credential, and its own id for this submission. */
  api?: { credentialId: string; attemptId: string };
};

export type CourseAttemptOutcome =
  | { status: "passed"; certificateId: string }
  | { status: "failed"; score: number; correct: boolean[]; retakesLeft: number }
  | { status: "already_certified"; certificateId: string }
  | { status: "locked_out" }
  | { status: "balance_exhausted" }
  | { status: "course_retired" }
  /** API only: this attemptId is already recorded. */
  | { status: "repeat" };

export async function recordCourseAttempt(input: CourseAttemptInput): Promise<CourseAttemptOutcome> {
  const { course, attendee, api } = input;
  const email = attendee.email.toLowerCase();
  const scored = scoreQuiz(input.questions, input.answers);

  // The same row whether it passed or failed.
  const attempt = {
    courseId: course.id,
    companyId: course.companyId,
    attendeeName: attendee.name,
    attendeeEmail: email,
    licenseNumber: attendee.licenseNumber,
    licenseType: attendee.licenseType,
    licenseStates: attendee.licenseStates,
    deliveryMethod: input.courseFormat,
    courseType: course.application.courseType,
    quizResponses: input.answers,
    score: scored.score,
    completedAt: input.completedAt,
    apiCredentialId: api?.credentialId,
    apiAttemptId: api?.attemptId,
  };

  let result: { outcome: CourseAttemptOutcome; balanceAlert: BalanceAlert | null };
  try {
    result = await prisma.$transaction(async (tx) => {
      const done = (outcome: CourseAttemptOutcome, balanceAlert: BalanceAlert | null = null) => ({
        outcome,
        balanceAlert,
      });
      await tx.$executeRaw`select id from public.companies where id = ${course.companyId}::uuid for update`;

      if (api) {
        // Any row with this id is a repeat, even one an admin has since reset.
        const recorded = await tx.issuedCertificate.findUnique({
          where: { companyId_apiAttemptId: { companyId: course.companyId, apiAttemptId: api.attemptId } },
          select: { id: true },
        });
        if (recorded) return done({ status: "repeat" });
      }

      // The attempts that count. The attemptResetAt filter leaves out the failed
      // rows an admin has reset (lib/admin/attempt-reset.ts).
      const student = { courseId: course.id, attendeeEmail: emailIs(email) };
      const failed = await tx.issuedCertificate.findMany({
        where: { ...student, passed: false, attemptResetAt: null },
        select: { id: true },
      });
      // A pass is never stamped as reset, so there is nothing to filter, and one
      // that somehow was must still stop a second certificate. Superseded legacy
      // copies are read on purpose: they still mean this person is certified.
      const passed = await tx.issuedCertificate.findMany({
        where: { ...student, passed: true },
        orderBy: { issuedAt: "asc" },
        select: { id: true, supersededAt: true },
      });
      const existing = passed.find((p) => !p.supersededAt) ?? passed[0];
      if (existing) return done({ status: "already_certified", certificateId: existing.id });

      const decision = decideAttempt({ passedExists: false, failedCount: failed.length });
      if (decision.kind !== "allowed") return done({ status: "locked_out" });

      if (api) {
        // A provider can top up and resend, so an empty balance must not cost the
        // student an attempt. The page still records a failed attempt at zero.
        const company = await tx.company.findUniqueOrThrow({
          where: { id: course.companyId },
          select: { certBalance: true },
        });
        if (company.certBalance <= 0) return done({ status: "balance_exhausted" });
      }

      if (!scored.passed) {
        await tx.issuedCertificate.create({ data: { ...attempt, passed: false } });
        return done({
          status: "failed",
          score: scored.score,
          correct: scored.correct,
          retakesLeft: decision.retakesLeftIfFailed,
        });
      }

      // Re-checks the balance and retirement under this lock.
      const cert = await issueCertificateTx(tx, attempt);
      return done({ status: "passed", certificateId: cert.id }, cert.balanceAlert);
    });
  } catch (err) {
    if (err instanceof CourseRetiredError) return { status: "course_retired" };
    if (err instanceof CertBalanceExhaustedError) return { status: "balance_exhausted" };
    throw err;
  }

  // Committed. Tell the provider now if that issue ran their balance low or
  // out, instead of at the next morning's cron (lib/notifications/balance-alerts.ts).
  const { outcome, balanceAlert } = result;
  if (balanceAlert) queueBalanceCrossingAlert(course.companyId, balanceAlert);

  if (outcome.status === "failed" && outcome.retakesLeft === 0) {
    await notifyAttendeeLockedOut({
      kind: "course",
      title: course.application.courseTitle ?? "Accredited Course",
      idNumber: course.courseIdNumber,
      companyName: course.company.name,
      attendeeName: attendee.name,
      attendeeEmail: email,
    });
  }
  return outcome;
}
