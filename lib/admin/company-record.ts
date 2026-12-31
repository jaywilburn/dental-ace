import "server-only";
import { prisma } from "@/lib/prisma";
import { hasCertificateQuiz } from "@/lib/admin/course-quiz-status";
import { CATEGORIES, COURSE_FORMATS } from "@/lib/forms/application/schemas";
import { courseFormatLabel } from "@/lib/pdf/course-format-label";
import { parseStoredSurvey } from "@/lib/events/survey-schemas";
import { surveyResponseCounts } from "@/lib/events/survey-response-counts";

/*
  Everything /admin/companies/[id] shows, loaded once and handed to the tab
  components in app/admin/companies/[id]/_tabs/. The selects moved here
  unchanged from the old single-page version.
*/

export async function loadCompanyRecord(id: string) {
  const now = new Date();
  const company = await prisma.company.findUnique({
    where: { id },
    select: {
      id: true, name: true, applicationCredits: true,
      certBalance: true, certAlertThreshold: true, totalCertsIssued: true,
      contactEmail: true, contactPhone: true, addressLine1: true,
      addressLine2: true, city: true, state: true, zip: true,
      surveyEnabled: true, attendanceCodesEnabled: true,
      users: {
        orderBy: { createdAt: "asc" },
        select: { id: true, email: true, firstName: true, lastName: true, staffRole: true, createdAt: true },
      },
      billingTransactions: { orderBy: { createdAt: "desc" }, take: 15 },
      // Standalone courses only: event sessions author their question through
      // the event. Superseded rows were replaced by a renewal.
      accreditedCourses: {
        where: { eventId: null, supersededAt: null },
        orderBy: { approvedAt: "desc" },
        select: {
          id: true, courseIdNumber: true, approvedAt: true, expiresAt: true, certsIssuedCount: true,
          retiredAt: true, quizQuestions: true,
          application: { select: { courseTitle: true, ceHours: true, courseType: true, deliveryMethod: true } },
        },
      },
      // Unfinished "Add approved course" forms. Admins only: the company never
      // sees these (lib/admin/course-add.ts).
      adminCourseDrafts: {
        orderBy: { updatedAt: "desc" },
        select: {
          id: true, values: true, updatedAt: true,
          updatedBy: { select: { email: true, firstName: true, lastName: true } },
        },
      },
      // Named columns only: secretHash must never reach a page.
      apiCredentials: {
        orderBy: { createdAt: "desc" },
        select: {
          id: true, label: true, mode: true, clientId: true, secretLast4: true,
          createdAt: true, lastUsedAt: true, revokedAt: true,
        },
      },
    },
  });
  if (!company) return null;

  const [submittedEvents, liveEvents, waiting] = await Promise.all([
    // Event surveys. Drafts are still in the wizard, so they have no survey to edit yet.
    prisma.event.findMany({
      where: { companyId: company.id, status: { not: "DRAFT" } },
      orderBy: { createdAt: "desc" },
      select: { id: true, name: true, eventIdNumber: true, eventDate: true, status: true, survey: true },
    }),
    prisma.event.count({ where: { companyId: company.id, status: "APPROVED", expiresAt: { gt: now } } }),
    prisma.certWaitlistEntry.count({ where: { companyId: company.id, notifiedAt: null } }),
  ]);

  const courses = company.accreditedCourses.map((c) => ({
    ...c,
    hasQuiz: hasCertificateQuiz(c.quizQuestions),
    expired: c.expiresAt < now,
    retired: c.retiredAt !== null,
    // Edit details pre-selects the canonical equivalent of a pre-2026-06
    // format ("Live/Online" -> "LIVE Online"); anything unmappable starts blank.
    formatOption: (COURSE_FORMATS as readonly string[]).includes(courseFormatLabel(c.application.deliveryMethod) ?? "")
      ? courseFormatLabel(c.application.deliveryMethod)!
      : "",
    subjectOption: (CATEGORIES as readonly string[]).includes(c.application.courseType ?? "")
      ? c.application.courseType!
      : "",
  }));
  const activeCourses = courses.filter((c) => !c.expired && !c.retired);
  // Retired courses are listed (an admin can always see what exists) but are
  // not offerings, so they never count toward "needs a quiz".
  const needsQuiz = activeCourses.filter((c) => !c.hasQuiz).length;

  // While the survey feature is off, events that already store questions
  // (e.g. written by a setup script) are still listed read-only, so an admin
  // can always see what exists; otherwise the switch alone hid them.
  const withQuestions = submittedEvents.map((e) => ({ ...e, questions: parseStoredSurvey(e.survey) }));
  const surveyEvents = company.surveyEnabled ? withQuestions : withQuestions.filter((e) => e.questions.length > 0);
  const responseCounts = await surveyResponseCounts(surveyEvents.map((e) => e.id));

  return {
    company,
    courses,
    needsQuiz,
    liveLinks: activeCourses.length + liveEvents,
    waiting,
    surveyEvents,
    responseCounts,
    eventsVisible: company.surveyEnabled || surveyEvents.length > 0,
  };
}

export type CompanyRecord = NonNullable<Awaited<ReturnType<typeof loadCompanyRecord>>>;
