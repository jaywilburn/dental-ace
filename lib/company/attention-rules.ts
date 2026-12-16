import type { AttentionChip, AttentionSeverity } from "@/lib/admin/attention-rules";

/*
  "Needs attention" for the provider (company) dashboard (pure; no DB). Same
  shape and rendering as the admin and Verify inboxes; the loader is
  lib/company/attention.ts. Order: attendees turned away first (no
  certificates left while links are live), then a low balance and courses
  attendees cannot finish, then the provider's own unfinished work. Anything at
  zero is left out, so an empty list means "all clear".

  The student waitlist (cert_waitlist_entries) is admins only and is never
  read here; a provider learns its links are paused from the balance alone.
*/

export type CompanyAttentionKey =
  | "links-paused"
  | "no-certs"
  | "low-balance"
  | "missing-quiz"
  | "rejected"
  | "drafts";

export type CompanyAttentionItem = {
  key: CompanyAttentionKey;
  severity: AttentionSeverity;
  title: string;
  detail?: string;
  href: string;
  actionLabel: string;
  chips?: AttentionChip[];
};

export type CourseRef = { id: string; title: string; courseIdNumber: string };
export type RejectedRef = { kind: "application" | "event"; id: string; title: string };
export type DraftRef = { kind: "application" | "event"; id: string; title: string };

export type CompanyAttentionInput = {
  certBalance: number;
  certAlertThreshold: number;
  /** Attendee links that would issue a certificate today (live courses + approved events). */
  liveLinks: number;
  /** Live standalone courses with no 5-question certificate quiz. */
  missingQuiz: CourseRef[];
  /** Rejected applications and events not yet revised. */
  rejected: RejectedRef[];
  /** Unfinished application and event drafts that hold some content. */
  drafts: DraftRef[];
};

export const AADB_EMAIL = "info@dentalace.org";
const CHIP_LIMIT = 12;

function plural(n: number, one: string, many: string): string {
  return n === 1 ? one : many;
}

function refHref(r: RejectedRef | DraftRef, status: "rejected" | "draft"): string {
  if (r.kind === "event") {
    // A draft event is reached only by its explicit id (ensureEventDraft never
    // resumes implicitly); a rejected one is revised from the events list.
    return status === "draft" ? `/company/events/new?eventId=${r.id}` : `/company/events/${r.id}`;
  }
  return status === "draft" ? "/company/applications/new" : `/company/applications/${r.id}`;
}

export function companyAttentionItems(input: CompanyAttentionInput): CompanyAttentionItem[] {
  const items: CompanyAttentionItem[] = [];
  const { certBalance, certAlertThreshold, liveLinks } = input;

  if (certBalance <= 0 && liveLinks > 0) {
    items.push({
      key: "links-paused",
      severity: "critical",
      title: "Your attendee links are paused: 0 certificates left",
      detail: `Attendees cannot get a certificate from your ${liveLinks} ${plural(liveLinks, "link", "links")} until you buy more`,
      href: "/company/buy/certs",
      actionLabel: "Buy certificates",
    });
  } else if (certBalance <= 0) {
    items.push({
      key: "no-certs",
      severity: "high",
      title: "You have no certificates left",
      detail: "Buy a bundle before attendees start using your links",
      href: "/company/buy/certs",
      actionLabel: "Buy certificates",
    });
  } else if (certBalance <= certAlertThreshold) {
    items.push({
      key: "low-balance",
      severity: "high",
      title: `Low certificate balance: ${certBalance} left, alert at ${certAlertThreshold}`,
      detail: "Top up so attendees are never turned away",
      href: "/company/buy/certs",
      actionLabel: "Buy certificates",
    });
  }

  if (input.missingQuiz.length > 0) {
    const n = input.missingQuiz.length;
    items.push({
      key: "missing-quiz",
      severity: "high",
      title: `${n} ${plural(n, "course has", "courses have")} no quiz, so attendees cannot get a certificate`,
      detail: "AADB adds the quiz for you. Email us the 5 questions and answers",
      href: `mailto:${AADB_EMAIL}?subject=${encodeURIComponent("Quiz needed for my course")}`,
      actionLabel: "Contact AADB",
      chips: input.missingQuiz.slice(0, CHIP_LIMIT).map((c) => ({
        key: c.id,
        label: c.title,
        meta: c.courseIdNumber,
        href: "/company/courses",
      })),
    });
  }

  if (input.rejected.length > 0) {
    const n = input.rejected.length;
    const only = n === 1 ? input.rejected[0] : null;
    items.push({
      key: "rejected",
      severity: "medium",
      title: `${n} ${plural(n, "submission was", "submissions were")} not approved, revise and resubmit for free`,
      detail: only ? only.title : "Open each one to see the reviewer's notes",
      href: only ? refHref(only, "rejected") : "/company/courses",
      actionLabel: only ? "Revise" : "View",
      chips:
        n > 1
          ? input.rejected.slice(0, CHIP_LIMIT).map((r) => ({
              key: `${r.kind}-${r.id}`,
              label: r.title,
              meta: r.kind === "event" ? "Event" : "Course",
              href: refHref(r, "rejected"),
            }))
          : undefined,
    });
  }

  if (input.drafts.length > 0) {
    const n = input.drafts.length;
    const only = n === 1 ? input.drafts[0] : null;
    items.push({
      key: "drafts",
      severity: "low",
      title: `${n} ${plural(n, "draft", "drafts")} not finished`,
      detail: only ? only.title : undefined,
      href: only ? refHref(only, "draft") : refHref(input.drafts[0], "draft"),
      actionLabel: "Continue",
      chips:
        n > 1
          ? input.drafts.slice(0, CHIP_LIMIT).map((d) => ({
              key: `${d.kind}-${d.id}`,
              label: d.title,
              meta: d.kind === "event" ? "Event" : "Course",
              href: refHref(d, "draft"),
            }))
          : undefined,
    });
  }

  return items;
}
