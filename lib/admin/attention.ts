import "server-only";
import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { hasCertificateQuiz } from "@/lib/admin/course-quiz-status";
import { draftLabel, parseDraftValues } from "@/lib/admin/course-add-rules";
import { rankBlockedLinkCompanies, type BlockedLinkRow } from "@/lib/admin/blocked-links";
import { loadLockedAttendees } from "@/lib/admin/locked-attendees";
import { attentionItems, type AttentionItem, type MissingQuizInput, type NavCounts } from "@/lib/admin/attention-rules";

/*
  Loads everything the dashboard's "Needs attention" list shows and hands it to
  attentionItems (lib/admin/attention-rules.ts) for ordering and copy.

  The blocked-link, missing-quiz and draft queries moved here unchanged from
  the old app/admin/page.tsx. Pending review counts what the reviewer queue
  shows: standalone applications (event sessions are reviewed with their
  event) plus events.
*/

const LEAD_WINDOW_DAYS = 7;

const countPendingAccessRequests = cache(() => prisma.accessRequest.count({ where: { status: "PENDING" } }));

// Leads have no "handled" status, so "new" means received in the last week.
const countNewLeads = cache(() =>
  prisma.marketingLead.count({
    where: { createdAt: { gte: new Date(Date.now() - LEAD_WINDOW_DAYS * 24 * 60 * 60 * 1000) } },
  }),
);

// cache(): shared by the sidebar badge and the inbox within one request.
const loadBlockedLinks = cache(async () => {
  const rows = await prisma.$queryRaw<BlockedLinkRow[]>`
    select c.id, c.name,
      (select count(*) from public.accredited_courses ac
        where ac.company_id = c.id and ac.event_id is null and ac.superseded_at is null
          and ac.retired_at is null and ac.expires_at > now())::int as "liveCourses",
      (select count(*) from public.events e
        where e.company_id = c.id and e.status = 'APPROVED' and e.expires_at > now())::int as "liveEvents",
      (select count(*) from public.cert_waitlist_entries w
        where w.company_id = c.id and w.notified_at is null)::int as "waiting",
      (select count(*) from public.notification_log n
        where n.company_id = c.id and n.kind = 'cert_link_blocked'
          and n.sent_at > now() - interval '30 days')::int as "blockedDays",
      (select max(n.sent_at) from public.notification_log n
        where n.company_id = c.id and n.kind = 'cert_link_blocked') as "lastBlockedAt",
      (select count(*) from public.users u where u.company_id = c.id)::int as "accountHolders"
    from public.companies c
    where c.cert_balance <= 0`;
  return rankBlockedLinkCompanies(rows);
});

/**
 * Companies whose active standalone courses cannot issue certificates (no
 * 5-question quiz). Companies holding certificates sort first: their
 * attendees are the ones hitting the error. Retired courses are closed, not
 * "missing a quiz".
 */
export async function loadMissingQuizCompanies(): Promise<MissingQuizInput[]> {
  const courses = await prisma.accreditedCourse.findMany({
    where: { eventId: null, supersededAt: null, retiredAt: null, expiresAt: { gt: new Date() } },
    select: { quizQuestions: true, company: { select: { id: true, name: true, certBalance: true } } },
  });
  const byCompany = new Map<string, MissingQuizInput>();
  for (const c of courses) {
    if (hasCertificateQuiz(c.quizQuestions)) continue;
    const entry = byCompany.get(c.company.id) ?? { ...c.company, count: 0 };
    entry.count += 1;
    byCompany.set(c.company.id, entry);
  }
  return [...byCompany.values()].sort(
    (a, b) =>
      Number(b.certBalance > 0) - Number(a.certBalance > 0) || b.count - a.count || a.name.localeCompare(b.name),
  );
}

export async function loadAdminAttention(): Promise<AttentionItem[]> {
  const [blockedLinks, missingQuiz, locked, accessRequests, pendingApps, pendingEvents, drafts, newLeads] =
    await Promise.all([
      loadBlockedLinks(),
      loadMissingQuizCompanies(),
      loadLockedAttendees(),
      countPendingAccessRequests(),
      prisma.courseApplication.count({ where: { status: "PENDING", eventId: null } }),
      prisma.event.count({ where: { status: "PENDING" } }),
      prisma.adminCourseDraft.findMany({
        orderBy: { updatedAt: "desc" },
        select: { id: true, values: true, company: { select: { id: true, name: true } } },
      }),
      countNewLeads(),
    ]);

  return attentionItems({
    blockedLinks,
    missingQuiz,
    lockedAttendees: locked.length,
    accessRequests,
    pendingReview: pendingApps + pendingEvents,
    drafts: drafts.map((d) => ({
      id: d.id,
      companyId: d.company.id,
      companyName: d.company.name,
      label: draftLabel(parseDraftValues(d.values)),
    })),
    newLeads,
  });
}

/** Sidebar badge counts. Cheaper than the full inbox: counts only. */
export async function loadNavCounts(): Promise<NavCounts> {
  const [locked, accessRequests, blockedLinks, newLeads] = await Promise.all([
    loadLockedAttendees(),
    countPendingAccessRequests(),
    loadBlockedLinks(),
    countNewLeads(),
  ]);
  return { lockedAttendees: locked.length, accessRequests, blockedLinks: blockedLinks.length, newLeads };
}
