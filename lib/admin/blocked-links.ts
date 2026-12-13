/*
  "Links turning attendees away" on the admin dashboard: companies whose
  cert_balance is 0 while they still have a live course or event attendee
  link, so every student who opens it is refused a certificate. Pure ranking;
  the query lives in app/admin/page.tsx. Waiting students come first (someone
  is owed an email), then recent blocked days (lib/attend/cert-waitlist.ts logs
  one per company per day), then the companies with the most live links.
*/

export type BlockedLinkRow = {
  id: string;
  name: string;
  liveCourses: number;
  liveEvents: number;
  /** Waitlist entries not yet emailed. */
  waiting: number;
  /** Days in the last 30 on which a link was opened and refused. */
  blockedDays: number;
  lastBlockedAt: Date | null;
  accountHolders: number;
};

export type RankedBlockedLink = BlockedLinkRow & { liveLinks: number };

export function rankBlockedLinkCompanies(rows: BlockedLinkRow[]): RankedBlockedLink[] {
  return rows
    .map((r) => ({ ...r, liveLinks: r.liveCourses + r.liveEvents }))
    .filter((r) => r.liveLinks > 0)
    .sort(
      (a, b) =>
        b.waiting - a.waiting ||
        b.blockedDays - a.blockedDays ||
        b.liveLinks - a.liveLinks ||
        a.name.localeCompare(b.name),
    );
}
