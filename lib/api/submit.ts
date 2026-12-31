import "server-only";
import { after, type NextResponse } from "next/server";
import { certificateQuizSchema } from "@/lib/admin/course-quiz-status";
import type { ApiCaller } from "@/lib/api/authenticate";
import { loadApiCertificate } from "@/lib/api/certificates";
import { loadApiCourse, queueNoCertificatesAlert, type ApiCourse } from "@/lib/api/courses";
import { answersFromIds, questionId, quizVersion } from "@/lib/api/quiz";
import { apiError, apiJson } from "@/lib/api/respond";
import { sampleCertificate } from "@/lib/api/sample";
import { parseSubmission, type Submission } from "@/lib/api/submission-schema";
import { recordCourseAttempt } from "@/lib/attend/course-attempt";
import { emailCertificate, renderAndStoreCertificate } from "@/lib/attend/course-delivery";
import { emailIs } from "@/lib/attend/email-match";
import { MAX_ATTEMPTS } from "@/lib/attend/lockout";
import { scoreQuiz, type QuizResult } from "@/lib/attend/scoring";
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

  A TEST credential is checked and graded the same way, but reads no
  certificate or attempt, saves nothing and gets the sample certificate.
*/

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

/** A graded failure, with which questions were right but never what the answers are. */
function failedResponse(score: number, attemptsLeft: number, marks: boolean[]): NextResponse {
  return apiJson({
    result: "failed",
    score,
    attempts_left: attemptsLeft,
    questions: marks.map((correct, i) => ({ id: questionId(i), correct })),
  });
}

/** The answer to a TEST caller: a first attempt, graded and then forgotten. */
function testResponse(course: ApiCourse, sub: Submission, graded: QuizResult): NextResponse {
  if (!graded.passed) return failedResponse(graded.score, MAX_ATTEMPTS - 1, graded.correct);
  const certificate = sampleCertificate({
    course_id: course.courseIdNumber,
    course_title: course.application.courseTitle ?? course.courseIdNumber,
    provider: course.company.name,
    ce_hours: Number(course.application.ceHours ?? 0),
    student_name: sub.attendee.name,
    completed_on: sub.completedOn,
  });
  return apiJson({ result: "passed", already_issued: false, certificate }, 201);
}

/** The recorded outcome of this attempt_id, or null when it is new. */
async function repeatResponse(
  caller: ApiCaller,
  course: ApiCourse,
  sub: Submission,
): Promise<NextResponse | null> {
  const recorded = await prisma.issuedCertificate.findUnique({
    where: { companyId_apiAttemptId: { companyId: caller.companyId, apiAttemptId: sub.attemptId } },
    select: { id: true, courseId: true, attendeeEmail: true, passed: true, score: true },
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
  // No per-question marks: the quiz may have been edited since, and the row does
  // not say which version its answers were given to.
  return apiJson({
    result: "failed",
    score: recorded.score,
    attempts_left: Math.max(0, MAX_ATTEMPTS - failures),
  });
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

  const isTest = caller.mode === "TEST";
  if (!isTest) {
    const recorded =
      (await repeatResponse(caller, course, sub)) ??
      (await alreadyCertifiedResponse(caller, course, sub));
    if (recorded) return recorded;
  }

  if (isCourseClosed(course)) return apiError("course_closed");
  const quiz = certificateQuizSchema.safeParse(course.quizQuestions);
  if (!quiz.success) return apiError("course_not_ready");
  if (quizVersion(quiz.data) !== sub.quizVersion) return apiError("quiz_changed");
  const given = answersFromIds(quiz.data, sub.answers);
  if (!given.ok) return apiError("invalid_request", { fields: given.fields });

  if (isTest) return testResponse(course, sub, scoreQuiz(quiz.data, given.answers));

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
      const rendering = renderAndStoreCertificate(delivery);
      // Queued before the render finishes, in case the request is stopped during
      // it: a repeat never sends this email.
      after(async () => emailCertificate(delivery, (await rendering).pdf));
      await rendering;
      return issuedResponse(caller, outcome.certificateId, { isNew: true });
    }
    case "failed":
      return failedResponse(outcome.score, outcome.retakesLeft, outcome.correct);
    // The next two were recorded between the checks above and the lock.
    case "repeat": {
      const repeat = await repeatResponse(caller, course, sub);
      if (!repeat) throw new Error("A repeated attempt_id has no recorded row");
      return repeat;
    }
    case "already_certified":
      return issuedResponse(caller, outcome.certificateId, { isNew: false });
    case "locked_out":
      return apiError("attempts_exhausted");
    case "balance_exhausted":
      queueNoCertificatesAlert(course);
      return apiError("no_certificates_available");
    case "course_retired":
      return apiError("not_found");
  }
}
