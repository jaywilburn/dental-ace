import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ConsolePageHeader as PageHeader } from "@/components/console/console-shell";
import { QuizFields } from "@/components/application-form/steps/quiz-fields";
import { Button, FormActions } from "@/components/ui/button";
import { QuizPreviewCard } from "@/components/application-form/detail-section";
import { requireStaff } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { certificateQuizSchema } from "@/lib/admin/course-quiz-status";
import { saveCourseQuiz } from "@/lib/admin/course-quiz";

/*
  ADMIN-only editor for the 5-question certificate quiz on an already-approved
  course. Exists because legacy-migrated courses arrived with an empty quiz,
  which keeps their public attendee link unavailable ("not configured for
  certificates"). Reached from the Courses section on /admin/companies/[id], the admin
  dashboard's missing-quiz alert, and the Quiz column on /reviewer/approved.
*/

export default async function AdminCourseQuizPage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  await requireStaff("ADMIN");
  const { courseId } = await params;
  const { ok, error } = await searchParams;

  // The PK is a UUID column; a malformed id would make Prisma throw instead of
  // falling through to notFound(). Validate before touching the DB.
  if (!z.guid().safeParse(courseId).success) notFound();

  const course = await prisma.accreditedCourse.findUnique({
    where: { id: courseId },
    select: {
      id: true,
      courseIdNumber: true,
      approvedAt: true,
      expiresAt: true,
      quizQuestions: true,
      attendeeLinkToken: true,
      eventId: true,
      company: { select: { id: true, name: true } },
      application: { select: { courseTitle: true, ceHours: true } },
    },
  });
  if (!course) notFound();

  const saved = certificateQuizSchema.safeParse(course.quizQuestions);
  const title = course.application.courseTitle ?? `Course ${course.courseIdNumber}`;
  const dateFmt = { month: "short", day: "numeric", year: "numeric" } as const;

  // Event courses with a SINGLE MC question (FULL_EVENT_QUIZ) author it through
  // the event, not this standalone 5-question editor, so refuse them (a save
  // here would overwrite the single question with five). Event courses that hold
  // a full 5-question quiz (legacy full-course events, incl. pre-July-2026
  // SELECTIVE_INLINE) stay editable; the discriminator is quiz shape
  // (!saved.success), not eventId alone.
  const backLink = (
    <Link href={`/admin/companies/${course.company.id}?tab=courses`} className="btn">
      Back to {course.company.name}
    </Link>
  );

  if (course.eventId && !saved.success) {
    return (
      <div className="page-wide">
        <PageHeader
          title="Certificate Quiz"
          subtitle={`${course.courseIdNumber} · ${title}`}
          action={backLink}
        />
        <p className="banner" role="status">
          This course is a session of an event. Its attendee question is set when the event is created and is not
          edited here.
        </p>
      </div>
    );
  }

  return (
    <div className="page-wide">
      <PageHeader
        title="Certificate Quiz"
        subtitle={`${course.courseIdNumber} · ${title}`}
        action={backLink}
      />

      {ok === "saved" ? (
        <p className="banner banner-ok" role="status">
          Quiz saved. The attendee link now serves these questions.
        </p>
      ) : null}
      {error ? (
        <p className="banner banner-error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="stack">
        <section className="panel" aria-labelledby="course-heading">
          <h2 className="panel-heading" id="course-heading">
            Course
          </h2>
          <dl className="fact-grid">
            <div>
              <dt>Company</dt>
              <dd>{course.company.name}</dd>
            </div>
            <div>
              <dt>CE hours</dt>
              <dd className="tabular-nums">{Number(course.application.ceHours ?? 0).toFixed(1)}</dd>
            </div>
            <div>
              <dt>Approved</dt>
              <dd>{course.approvedAt.toLocaleDateString("en-US", dateFmt)}</dd>
            </div>
            <div>
              <dt>Expires</dt>
              <dd>{course.expiresAt.toLocaleDateString("en-US", dateFmt)}</dd>
            </div>
          </dl>
          <p className="field-hint" style={{ marginTop: 16 }}>
            Attendee link:{" "}
            <a
              href={`/attend/${course.attendeeLinkToken}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-link mono"
            >
              /attend/{course.attendeeLinkToken}
            </a>
          </p>
        </section>

        {saved.success ? (
          <QuizPreviewCard title="Saved quiz (currently live on the attendee link)" quiz={saved.data} />
        ) : (
          <p className="banner banner-warn" role="status" style={{ marginBottom: 0 }}>
            This course has no certificate quiz yet. Its public attendee link stays unavailable until a 5-question
            quiz is saved.
          </p>
        )}

        <section className="panel" aria-labelledby="quiz-editor-heading">
          <h2 className="panel-heading" id="quiz-editor-heading">
            {saved.success ? "Edit quiz" : "Add quiz"}
          </h2>
          <form action={saveCourseQuiz} className="stack" style={{ maxWidth: 820 }}>
            <input type="hidden" name="courseId" value={course.id} />
            <QuizFields draft={{ quiz: saved.success ? saved.data : undefined }} />
            <FormActions>
              <Button type="submit">Save quiz</Button>
            </FormActions>
          </form>
        </section>
      </div>
    </div>
  );
}
