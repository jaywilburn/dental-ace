import type { StaffRole } from "@prisma/client";

/*
  AADB committee approval rules. Pure (no DB, no server-only) so they are unit
  tested directly and shared by the reviewer actions and pages.

  Until 2026-12 one reviewer's Approve accredited a course on the spot, which
  took it out of the queue before the rest of the committee could look at it
  (the AADB president's "locking out all other approvers" report). Now an item
  is accredited only once REQUIRED_APPROVALS distinct committee members
  (staff_role REVIEWER) have approved it. Admins oversee but do not vote. Any
  single rejection still decides, and it voids the approvals already cast.
*/

export const REQUIRED_APPROVALS = 3;

/** Only committee members vote, on approve and on reject. Admins are not a vote. */
export function canVote(user: { staffRole: StaffRole } | null | undefined): boolean {
  return user?.staffRole === "REVIEWER";
}

export type Tally = {
  count: number;
  required: number;
  remaining: number;
  /** The viewer already has a live approval on this item. */
  hasVoted: boolean;
  /** The viewer's approval would be the one that accredits the item. */
  willFinalize: boolean;
};

/** Tally of LIVE approvals (voided_at null) as seen by one viewer. */
export function tallyState(
  liveApprovals: ReadonlyArray<{ reviewerId: string }>,
  viewerId: string,
): Tally {
  const count = new Set(liveApprovals.map((a) => a.reviewerId)).size;
  const hasVoted = liveApprovals.some((a) => a.reviewerId === viewerId);
  return {
    count,
    required: REQUIRED_APPROVALS,
    remaining: Math.max(0, REQUIRED_APPROVALS - count),
    hasVoted,
    willFinalize: !hasVoted && count + 1 >= REQUIRED_APPROVALS,
  };
}

/** Whether a live-approval count (including the one just cast) accredits the item. */
export function reachesApproval(liveCount: number): boolean {
  return liveCount >= REQUIRED_APPROVALS;
}
