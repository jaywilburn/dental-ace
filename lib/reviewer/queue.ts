import "server-only";
import { prisma } from "@/lib/prisma";
import type { NavCounts } from "@/lib/nav/portal-nav";
import { canVote } from "@/lib/reviewer/committee-rules";

/*
  Sidebar badge for the reviewer area: pending items (standalone applications
  and events, the same set the queue lists) that the viewer has not approved
  yet. Admins never vote, so for them it is simply everything pending.
*/
export async function loadReviewerNavCounts(viewer: {
  id: string;
  staffRole: "NONE" | "REVIEWER" | "ADMIN";
}): Promise<NavCounts> {
  const notMine = canVote(viewer)
    ? { reviewApprovals: { none: { reviewerId: viewer.id, voidedAt: null } } }
    : {};
  const [apps, events] = await Promise.all([
    prisma.courseApplication.count({ where: { status: "PENDING", eventId: null, ...notMine } }),
    prisma.event.count({ where: { status: "PENDING", ...notMine } }),
  ]);
  return { reviewWaiting: apps + events };
}
