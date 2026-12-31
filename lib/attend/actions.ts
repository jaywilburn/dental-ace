"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { attendeeSubmissionSchema, flattenFieldErrors } from "@/lib/attend/schemas";
import { redactEmails } from "@/lib/attend/email-typo";
import { courseFormatLabel } from "@/lib/pdf/course-format-label";
import { COURSE_FORMATS } from "@/lib/forms/application/schemas";
import type { AttendeeAnswer } from "@/lib/attend/scoring";
import { recordCourseAttempt } from "@/lib/attend/course-attempt";
import { emailCertificate, renderAndStoreCertificate } from "@/lib/attend/course-delivery";
import { isCourseClosed } from "@/lib/courses/course-open";
import { rateLimit } from "@/lib/rate-limit";
import { rateLimitKeyFromHeaders } from "@/lib/verify/rate-limit";
import { quizQuestionSchema, type QuizQuestion } from "@/lib/forms/application/schemas";

/*
  Public attendee submission. Validates input, rate-limits per IP+token, loads
  the course and its quiz, then hands over to the path the provider API also
  uses: recordCourseAttempt grades, enforces the attempt limit and issues under
  the company lock, and course-delivery renders, stores and emails the PDF AFTER
  that commits, never rolling back the issued cert.
*/

const quizArraySchema = z.array(quizQuestionSchema).length(5);

export type AttendResult =
  | { status: "passed"; certificateId: string }
  | { status: "failed"; correct: boolean[]; canRetake: boolean; retakesLeft: number; correctAnswers?: CorrectAnswer[] }
  | { status: "locked_out" }
  | { status: "already_certified" }
  | { status: "rate_limited"; retryAfterMs: number }
  | { status: "balance_exhausted" }
  | { status: "course_inactive" }
  | { status: "invalid"; fieldErrors: Record<string, string[]> };

export type CorrectAnswer =
  | { type: "TF"; correctAnswer: "True" | "False" }
  | { type: "MC"; correctIndex: number };

function correctAnswersFor(questions: QuizQuestion[]): CorrectAnswer[] {
  return questions.map((q) =>
    q.type === "TF"
      ? { type: "TF", correctAnswer: q.correctAnswer }
      : { type: "MC", correctIndex: q.correctIndex },
  );
}

export async function submitAttendance(input: unknown): Promise<AttendResult> {
  const parsed = attendeeSubmissionSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors = flattenFieldErrors(parsed.error);
    // Field names + schema messages only, never submitted values (an email
    // typo suggestion is the one message carrying an address, so redact).
    console.error("[submitAttendance] invalid submission", redactEmails(JSON.stringify(fieldErrors)));
    return { status: "invalid", fieldErrors };
  }
  const sub = parsed.data;
  // Attendee-entered course completion date. Parsed at noon UTC so the calendar
  // date is stable regardless of server timezone (matches the legacy-migration
  // rows). Drives the cert + ProTrack.
  const completedAt = new Date(`${sub.completionDate}T12:00:00Z`);

  // Rate limit: 5 submissions / 10 min per IP+token.
  const h = await headers();
  const ip = rateLimitKeyFromHeaders(h as unknown as Headers);
  const limit = rateLimit(`attend:${ip}:${sub.token}`, { limit: 5, windowMs: 10 * 60 * 1000 });
  if (!limit.ok) return { status: "rate_limited", retryAfterMs: limit.retryAfterMs };

  const course = await prisma.accreditedCourse.findUnique({
    where: { attendeeLinkToken: sub.token },
    select: {
      id: true,
      companyId: true,
      company: { select: { name: true } },
      courseIdNumber: true,
      attendeeLinkToken: true,
      expiresAt: true,
      retiredAt: true,
      quizQuestions: true,
      application: {
        select: { courseTitle: true, ceHours: true, courseType: true, deliveryMethod: true },
      },
    },
  });
  // A retired course closes exactly like an expired one (lib/courses/course-open.ts).
  if (!course || isCourseClosed(course)) return { status: "course_inactive" };

  const quizParsed = quizArraySchema.safeParse(course.quizQuestions);
  if (!quizParsed.success) return { status: "course_inactive" };
  const questions = quizParsed.data;

  // The attendee's chosen Course Format becomes the certificate's deliveryMethod
  // (drives the cert's "Course Format" line + ProTrack sync). A stale pre-deploy
  // client bundle may omit it; fall back to the course's declared format.
  const certFormat =
    sub.courseFormat ?? courseFormatLabel(course.application.deliveryMethod) ?? COURSE_FORMATS[0];

  const attendee = {
    name: sub.attendeeName,
    email: sub.attendeeEmail,
    licenseNumber: sub.licenseNumber ?? null,
    licenseType: sub.licenseType ?? null,
    licenseStates: sub.licenseStates,
  };

  const outcome = await recordCourseAttempt({
    course,
    attendee,
    questions,
    answers: sub.answers as AttendeeAnswer[],
    courseFormat: certFormat,
    completedAt,
  });

  switch (outcome.status) {
    case "passed": {
      const { certificateId } = outcome;
      const delivery = { course, attendee, courseFormat: certFormat, completedAt, certificateId, viaApi: false };
      const { pdf } = await renderAndStoreCertificate(delivery);
      await emailCertificate(delivery, pdf);
      return { status: "passed", certificateId };
    }
    case "failed": {
      const canRetake = outcome.retakesLeft > 0;
      return {
        status: "failed",
        correct: outcome.correct,
        canRetake,
        retakesLeft: outcome.retakesLeft,
        // Shown only once there is no attempt left to use them on.
        correctAnswers: canRetake ? undefined : correctAnswersFor(questions),
      };
    }
    case "already_certified":
      return { status: "already_certified" };
    case "locked_out":
      return { status: "locked_out" };
    case "balance_exhausted":
      return { status: "balance_exhausted" };
    case "course_retired":
      return { status: "course_inactive" };
    case "repeat":
      throw new Error("recordCourseAttempt reported a repeat without an api attempt id");
  }
}
