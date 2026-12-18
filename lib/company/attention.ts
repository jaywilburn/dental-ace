import "server-only";
import { prisma } from "@/lib/prisma";
import { hasCertificateQuiz } from "@/lib/admin/course-quiz-status";
import {
  companyAttentionItems,
  type CompanyAttentionItem,
  resumableApplicationDraft,
  type DraftRef,
  type RejectedRef,
} from "@/lib/company/attention-rules";

/*
  Loads the provider dashboard's "Needs attention" inbox for ONE company
  (rules: lib/company/attention-rules.ts). Every query is scoped by companyId.
  Live links match the admin definition (lib/admin/attention.ts): standalone
  courses not superseded, retired or expired, plus approved unexpired events.
  Never reads cert_waitlist_entries (admins only).
*/

export async function loadCompanyAttention(
  companyId: string,
  company: { certBalance: number; certAlertThreshold: number },
): Promise<CompanyAttentionItem[]> {
  const now = new Date();
  const [liveCourses, liveEvents, rejectedApps, rejectedEvents, newestAppDraft, eventDrafts] = await Promise.all([
    prisma.accreditedCourse.findMany({
      where: { companyId, eventId: null, supersededAt: null, retiredAt: null, expiresAt: { gt: now } },
      select: {
        id: true,
        courseIdNumber: true,
        quizQuestions: true,
        application: { select: { courseTitle: true } },
      },
      orderBy: { approvedAt: "desc" },
    }),
    prisma.event.count({ where: { companyId, status: "APPROVED", expiresAt: { gt: now } } }),
    prisma.courseApplication.findMany({
      where: { companyId, status: "REJECTED", eventId: null },
      select: { id: true, courseTitle: true },
      orderBy: { reviewedAt: "desc" },
    }),
    prisma.event.findMany({
      where: { companyId, status: "REJECTED" },
      select: { id: true, name: true },
      orderBy: { reviewedAt: "desc" },
    }),
    // The one application draft the wizard can resume: the same query as
    // ensureDraft (newest standalone DRAFT, empty or not). Listed only when it
    // has content; see resumableApplicationDraft.
    prisma.courseApplication.findFirst({
      where: { companyId, status: "DRAFT", eventId: null },
      select: { id: true, courseTitle: true, applicationData: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.event.findMany({
      where: { companyId, status: "DRAFT" },
      select: { id: true, name: true },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const rejected: RejectedRef[] = [
    ...rejectedApps.map((a) => ({ kind: "application" as const, id: a.id, title: a.courseTitle ?? "Untitled course" })),
    ...rejectedEvents.map((e) => ({ kind: "event" as const, id: e.id, title: e.name || "Untitled event" })),
  ];
  const drafts: DraftRef[] = [
    ...[resumableApplicationDraft(newestAppDraft)].filter((d): d is DraftRef => d !== null),
    ...eventDrafts.map((e) => ({ kind: "event" as const, id: e.id, title: e.name || "Untitled event" })),
  ];

  return companyAttentionItems({
    certBalance: company.certBalance,
    certAlertThreshold: company.certAlertThreshold,
    liveLinks: liveCourses.length + liveEvents,
    missingQuiz: liveCourses
      .filter((c) => !hasCertificateQuiz(c.quizQuestions))
      .map((c) => ({
        id: c.id,
        courseIdNumber: c.courseIdNumber,
        title: c.application.courseTitle ?? c.courseIdNumber,
      })),
    rejected,
    drafts,
  });
}
