/*
  "Needs attention" inbox for the admin dashboard (pure; no DB).

  lib/admin/attention.ts loads the raw counts; this module turns them into the
  ordered rows the dashboard renders. One ordering rule: students turned away
  first, then attendee-facing breakage, then the queues an admin works through.
  Anything at zero is left out, so an empty list means "all clear".
*/

export type AttentionSeverity = "critical" | "high" | "medium" | "low";

/** A company chip shown when an inbox row is expanded. */
export type AttentionChip = { key: string; label: string; meta: string; href: string };

export type AttentionItem = {
  key: AttentionKey;
  severity: AttentionSeverity;
  title: string;
  detail?: string;
  href: string;
  actionLabel: string;
  chips?: AttentionChip[];
};

export const ATTENTION_KEYS = [
  "blocked-links",
  "missing-quiz",
  "locked-attendees",
  "access-requests",
  "pending-review",
  "course-drafts",
  "new-leads",
] as const;
export type AttentionKey = (typeof ATTENTION_KEYS)[number];

export type BlockedLinkInput = { id: string; name: string; liveLinks: number; waiting: number };
export type MissingQuizInput = { id: string; name: string; count: number; certBalance: number };
export type DraftInput = { id: string; companyId: string; companyName: string; label: string };

export type AttentionInput = {
  blockedLinks: BlockedLinkInput[];
  /** Already sorted: companies with certificates to give first. */
  missingQuiz: MissingQuizInput[];
  lockedAttendees: number;
  accessRequests: number;
  pendingReview: number;
  /** Most recently saved first. */
  drafts: DraftInput[];
  newLeads: number;
};

function plural(n: number, one: string, many: string): string {
  return n === 1 ? one : many;
}

export function attentionItems(input: AttentionInput): AttentionItem[] {
  const items: AttentionItem[] = [];

  if (input.blockedLinks.length > 0) {
    const links = input.blockedLinks.reduce((n, c) => n + c.liveLinks, 0);
    const waiting = input.blockedLinks.reduce((n, c) => n + c.waiting, 0);
    const providers = input.blockedLinks.length;
    items.push({
      key: "blocked-links",
      severity: "critical",
      title: `${links} attendee ${plural(links, "link is", "links are")} turning students away`,
      detail:
        `${providers} ${plural(providers, "provider has", "providers have")} no certificates left` +
        (waiting > 0 ? ` · ${waiting} ${plural(waiting, "student", "students")} waiting` : ""),
      href: "/admin/companies?filter=zero",
      actionLabel: "Review links",
      chips: input.blockedLinks.map((c) => ({
        key: c.id,
        label: c.name,
        meta: c.waiting > 0 ? `${c.waiting} waiting` : `${c.liveLinks} ${plural(c.liveLinks, "link", "links")}`,
        href: `/admin/companies/${c.id}?tab=billing`,
      })),
    });
  }

  const quizCourses = input.missingQuiz.reduce((n, c) => n + c.count, 0);
  if (quizCourses > 0) {
    const withCerts = input.missingQuiz.filter((c) => c.certBalance > 0).length;
    items.push({
      key: "missing-quiz",
      severity: "high",
      title: `${quizCourses} active ${plural(quizCourses, "course is", "courses are")} missing a certificate quiz`,
      detail:
        withCerts > 0
          ? `${withCerts} ${plural(withCerts, "provider has", "providers have")} certificates to give, so attendees are hitting this now`
          : "Attendees cannot earn a certificate until the quiz is added",
      href: "/admin/companies?filter=missing-quiz",
      actionLabel: "Fix courses",
      chips: input.missingQuiz.map((c) => ({
        key: c.id,
        label: c.name,
        meta: `${c.count} ${plural(c.count, "course", "courses")}`,
        href: `/admin/companies/${c.id}?tab=courses`,
      })),
    });
  }

  if (input.lockedAttendees > 0) {
    const n = input.lockedAttendees;
    items.push({
      key: "locked-attendees",
      severity: "high",
      title: `${n} ${plural(n, "attendee is", "attendees are")} locked out of a quiz`,
      detail: "They used all their attempts and were told to contact AADB",
      href: "/admin/attempts",
      actionLabel: "Review locks",
    });
  }

  if (input.accessRequests > 0) {
    const n = input.accessRequests;
    items.push({
      key: "access-requests",
      severity: "medium",
      title: `${n} access ${plural(n, "request is", "requests are")} waiting`,
      detail: "People asking for DentalACE, Verify, reviewer or admin access",
      href: "/admin/access-requests",
      actionLabel: "Review requests",
    });
  }

  if (input.pendingReview > 0) {
    const n = input.pendingReview;
    items.push({
      key: "pending-review",
      severity: "medium",
      title: `${n} ${plural(n, "application is", "applications are")} pending review`,
      detail: "Courses and events waiting for a reviewer",
      href: "/reviewer",
      actionLabel: "Open queue",
    });
  }

  if (input.drafts.length > 0) {
    const n = input.drafts.length;
    const latest = input.drafts[0];
    items.push({
      key: "course-drafts",
      severity: "low",
      title: `${n} unfinished course ${plural(n, "draft", "drafts")}`,
      detail: "Saved from Add approved course. Companies cannot see these yet",
      href: `/admin/companies/${latest.companyId}/courses/new?draft=${latest.id}`,
      actionLabel: n === 1 ? "Resume draft" : "Resume latest",
      chips:
        n > 1
          ? input.drafts.map((d) => ({
              key: d.id,
              label: d.label,
              meta: d.companyName,
              href: `/admin/companies/${d.companyId}/courses/new?draft=${d.id}`,
            }))
          : undefined,
    });
  }

  if (input.newLeads > 0) {
    const n = input.newLeads;
    items.push({
      key: "new-leads",
      severity: "low",
      title: `${n} new ${plural(n, "lead", "leads")} this week`,
      href: "/admin/leads",
      actionLabel: "View leads",
    });
  }

  return items;
}

/** Counts for the sidebar badges, keyed by the nav item that shows them. */
export const NAV_BADGE_KEYS = ["lockedAttendees", "accessRequests", "blockedLinks", "newLeads"] as const;
export type NavBadgeKey = (typeof NAV_BADGE_KEYS)[number];
export type NavCounts = Partial<Record<NavBadgeKey, number>>;
