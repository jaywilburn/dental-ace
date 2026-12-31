import "server-only";
import { after, type NextResponse } from "next/server";
import { certificateQuizSchema } from "@/lib/admin/course-quiz-status";
import type { ApiCaller } from "@/lib/api/authenticate";
import { loadApiCertificate } from "@/lib/api/certificates";
import { loadApiCourse, queueNoCertificatesAlert, type ApiCourse } from "@/lib/api/courses";
import { answersFromIds, questionId, quizVersion } from "@/lib/api/quiz";
import { apiError, apiJson } from "@/lib/api/respond";
import { parseSubmission, type Submission } from "@/lib/api/submission-schema";
import { recordCourseAttempt } from "@/lib/attend/course-attempt";
import { emailCertificate, renderAndStoreCertificate } from "@/lib/attend/course-delivery";
import { MAX_ATTEMPTS } from "@/lib/attend/lockout";
import { scoreQuiz, type AttendeeAnswer } from "@/lib/attend/scoring";
import { isCourseClosed } from "@/lib/courses/course-open";
import { COURSE_FORMATS } from "@/lib/forms/application/schemas";
import { courseFormatLabel } from "@/lib/pdf/course-format-label";
import { prisma } from "@/lib/prisma";

/*
  POST /api/v1/certificates: grade a student's quiz and answer with the official
  certificate or the score. Grading, attempt limits and issuing are the attendee
  page's own path (recordCourseAttempt), which re-checks everything under the
  company lock. The checks here come first so that a retry, or a student who is
  already certified, gets the recorded outcome even when the course has since
  expired, its quiz has changed or the balance is empty.
*/

/** Prisma sends a case-insensitive equals as ILIKE without escaping it, so the
 *  _ in jane_doe@ would also match another student's address. */
function emailIs(email: string) {
  return { equals: email.toLowerCase().replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const };
}

async function issuedResponse(
  caller: ApiCaller,
  certificateId: string,
  { isNew }: { isNew: boolean },
): Promise<NextResponse> {
  const certificate = await loadApiCertificate(caller.companyId, certificateId, { renderMissing: !isNew });
  // Superseded, or its course was retired a moment ago: hidden from the provider.
  if (!certificate) return apiError("not_found");
  return apiJson({ result: "passed", already_issued: !isNew, certificate }, isNew ? 201 : 200);
}

function failedResponse(score: number, attemptsLeft: number, correct: boolean[] | null): NextResponse {
  return apiJson({
    result: "failed",
    score,
    attempts_left: attemptsLeft,
    ...(correct && { questions: correct.map((c, i) => ({ id: questionId(i), correct: c })) }),
  });
}

/** The recorded outcome of this attempt_id, or null when it is new. */
async function repeatResponse(
  caller: ApiCaller,
  course: ApiCourse,
  sub: Submission,
): Promise<NextResponse | null> {
  const recorded = await prisma.issuedCertificate.findUnique({
    where: { companyId_apiAttemptId: { companyId: caller.companyId, apiAttemptId: sub.attemptId } },
    select: { id: true, courseId: true, attendeeEmail: true, passed: true, score: true, quizResponses: true },
  });
  if (!recorded) return null;
  if (
    recorded.courseId !== course.id ||
    recorded.attendeeEmail.toLowerCase() !== sub.attendee.email.toLowerCase()
  ) {
    return apiError("attempt_id_reused");
  }
  if (recorded.passed) return issuedResponse(caller, recorded.id, { isNew: false });

  const failures = await prisma.issuedCertificate.count({
    where: {
      courseId: course.id,
      attendeeEmail: emailIs(sub.attendee.email),
      passed: false,
      attemptResetAt: null,
    },
  });
  // The stored answers can be marked only against the quiz they were given to.
  const quiz = certificateQuizSchema.safeParse(course.quizQuestions);
  const correct =
    quiz.success && quizVersion(quiz.data) === sub.quizVersion
      ? scoreQuiz(quiz.data, recorded.quizResponses as AttendeeAnswer[]).correct
      : null;
  return failedResponse(recorded.score, Math.max(0, MAX_ATTEMPTS - failures), correct);
}

/** The student's existing certificate for this course, or null. */
async function alreadyCertifiedResponse(
  caller: ApiCaller,
  course: ApiCourse,
  sub: Submission,
): Promise<NextResponse | null> {
  // As in recordCourseAttempt: superseded copies still count as certified, and
  // the copy that is still shown is preferred. A student who somehow has only a
  // superseded copy gets not_found, because the API never shows those.
  const passed = await prisma.issuedCertificate.findMany({
    where: { courseId: course.id, attendeeEmail: emailIs(sub.attendee.email), passed: true },
    orderBy: { issuedAt: "asc" },
    select: { id: true, supersededAt: true },
  });
  const existing = passed.find((p) => !p.supersededAt) ?? passed[0];
  return existing ? issuedResponse(caller, existing.id, { isNew: false }) : null;
}

export async function submitCertificate(caller: ApiCaller, body: unknown): Promise<NextResponse> {
  const parsed = parseSubmission(body);
  if (!parsed.ok) return apiError("invalid_request", { fields: parsed.fields });
  const sub = parsed.data;

  const course = await loadApiCourse(caller.companyId, sub.courseId);
  if (!course) return apiError("not_found");

  const recorded =
    (await repeatResponse(caller, course, sub)) ?? (await alreadyCertifiedResponse(caller, course, sub));
  if (recorded) return recorded;

  if (isCourseClosed(course)) return apiError("course_closed");
  const quiz = certificateQuizSchema.safeParse(course.quizQuestions);
  if (!quiz.success) return apiError("course_not_ready");
  if (quizVersion(quiz.data) !== sub.quizVersion) return apiError("quiz_changed");
  const given = answersFromIds(quiz.data, sub.answers);
  if (!given.ok) return apiError("invalid_request", { fields: given.fields });

  const attempt = {
    course,
    attendee: sub.attendee,
    // The provider is not asked how the student took it. Same fallback as the page.
    courseFormat: courseFormatLabel(course.application.deliveryMethod) ?? COURSE_FORMATS[0],
    // Noon UTC keeps the calendar date the same in every US timezone, as on the page.
    completedAt: new Date(`${sub.completedOn}T12:00:00Z`),
  };
  const outcome = await recordCourseAttempt({
    ...attempt,
    questions: quiz.data,
    answers: given.answers,
    api: { credentialId: caller.credentialId, attemptId: sub.attemptId },
  });

  switch (outcome.status) {
    case "passed": {
      const delivery = { ...attempt, certificateId: outcome.certificateId, viaApi: true };
      const { pdf } = await renderAndStoreCertificate(delivery);
      // Queued before anything else can fail: a repeat never sends it.
      after(() => emailCertificate(delivery, pdf));
      return issuedResponse(caller, outcome.certificateId, { isNew: true });
    }
    case "failed":
      return failedResponse(outcome.score, outcome.retakesLeft, outcome.correct);
    // The next two were recorded between the checks above and the lock, so the
    // same checks now find them.
    case "repeat": {
      const repeat = await repeatResponse(caller, course, sub);
      if (!repeat) throw new Error("A repeated attempt_id has no recorded row");
      return repeat;
    }
    case "already_certified":
      return (await alreadyCertifiedResponse(caller, course, sub)) ?? apiError("not_found");
    case "locked_out":
      return apiError("attempts_exhausted");
    case "balance_exhausted":
      queueNoCertificatesAlert(course);
      return apiError("no_certificates_available");
    case "course_retired":
      return apiError("not_found");
  }
}
