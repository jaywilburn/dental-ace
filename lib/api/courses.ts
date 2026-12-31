import "server-only";
import { after, type NextResponse } from "next/server";
import { certificateQuizSchema } from "@/lib/admin/course-quiz-status";
import type { ApiCaller } from "@/lib/api/authenticate";
import { publicQuestions, quizVersion } from "@/lib/api/quiz";
import { apiError, apiJson } from "@/lib/api/respond";
import { recordBlockedVisitNow } from "@/lib/attend/cert-waitlist-live";
import type { AttemptCourse } from "@/lib/attend/course-attempt";
import { MAX_ATTEMPTS } from "@/lib/attend/lockout";
import { isCourseClosed } from "@/lib/courses/course-open";
import { prisma } from "@/lib/prisma";

/*
  A provider's course as the certificate API sees it, and GET
  /api/v1/courses/{course_id}. Only the caller's own standalone, unretired
  courses exist here; anything else is "not found", so the API never says
  whether another company's course number is real.
*/

const MAX_ID_LENGTH = 100;
// Postgres rejects NUL outright, and no course number holds any of these.
const UNSTORABLE = /[\p{Cc}\p{Cs}]/u;

export type ApiCourse = AttemptCourse & {
  expiresAt: Date;
  quizQuestions: unknown;
  company: { name: string; certBalance: number };
};

export async function loadApiCourse(
  companyId: string,
  courseIdNumber: string,
): Promise<ApiCourse | null> {
  if (courseIdNumber.length > MAX_ID_LENGTH || UNSTORABLE.test(courseIdNumber)) return null;
  return prisma.accreditedCourse.findFirst({
    // eventId: null leaves out event sessions, which certify through their event.
    where: { companyId, courseIdNumber, retiredAt: null, eventId: null },
    select: {
      id: true,
      companyId: true,
      courseIdNumber: true,
      attendeeLinkToken: true,
      expiresAt: true,
      quizQuestions: true,
      company: { select: { name: true, certBalance: true } },
      application: {
        select: { courseTitle: true, ceHours: true, courseType: true, deliveryMethod: true },
      },
    },
  });
}

export async function courseResponse(
  caller: ApiCaller,
  courseIdNumber: string,
): Promise<NextResponse> {
  const course = await loadApiCourse(caller.companyId, courseIdNumber);
  if (!course) return apiError("not_found");
  if (isCourseClosed(course)) return apiError("course_closed");
  const quiz = certificateQuizSchema.safeParse(course.quizQuestions);
  if (!quiz.success) return apiError("course_not_ready");

  const title = course.application.courseTitle ?? course.courseIdNumber;
  // Test submissions use no balance, so an empty one does not stop them.
  const accepting = caller.mode === "TEST" || course.company.certBalance > 0;
  if (!accepting) {
    // A site that reads this flag never submits, so this call is the only
    // chance to tell the provider and AADB (at most once a day).
    after(() =>
      recordBlockedVisitNow({
        companyId: course.companyId,
        kind: "course",
        title,
        idNumber: course.courseIdNumber,
        viaApi: true,
      }),
    );
  }

  return apiJson({
    course_id: course.courseIdNumber,
    title,
    ce_hours: Number(course.application.ceHours ?? 0),
    accepting_submissions: accepting,
    attempts_allowed: MAX_ATTEMPTS,
    quiz_version: quizVersion(quiz.data),
    questions: publicQuestions(quiz.data),
  });
}
