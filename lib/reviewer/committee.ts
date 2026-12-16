import "server-only";
import { redirect } from "next/navigation";
import type { Prisma } from "@prisma/client";
import { getCurrentUser } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { recordAdminAction } from "@/lib/admin/audit";
import { REQUIRED_APPROVALS, canVote, reachesApproval } from "@/lib/reviewer/committee-rules";

/*
  Committee voting on course applications and events. See committee-rules.ts
  for the policy. Every function taking `tx` runs inside the caller's
  transaction, after the caller has taken its advisory locks, so the global
  lock order stays: course advisory lock, event advisory lock, item row lock.
*/

export type ReviewSubject = { kind: "application" | "event"; id: string };

/** Signed-in committee reviewer, or a redirect: admins back to the item with
 *  an explanation, anyone else to /login. */
export async function requireCommitteeReviewer(backTo: string) {
  const user = await getCurrentUser();
  if (!user || (user.staffRole !== "REVIEWER" && user.staffRole !== "ADMIN")) redirect("/login");
  if (!canVote(user)) redirect(`${backTo}?error=committee_only`);
  return user;
}

function subjectWhere(s: ReviewSubject): Prisma.ReviewApprovalWhereInput {
  return s.kind === "application" ? { courseApplicationId: s.id } : { eventId: s.id };
}

/** Row-lock the item and return its status (null when it does not exist). */
export async function lockSubjectStatus(
  tx: Prisma.TransactionClient,
  s: ReviewSubject,
): Promise<string | null> {
  const rows =
    s.kind === "application"
      ? await tx.$queryRaw<Array<{ status: string }>>`
          select status::text as status from course_applications where id = ${s.id}::uuid for update`
      : await tx.$queryRaw<Array<{ status: string }>>`
          select status::text as status from events where id = ${s.id}::uuid for update`;
  return rows[0]?.status ?? null;
}

export type CastResult =
  | { outcome: "duplicate"; count: number }
  | { outcome: "recorded"; count: number }
  | { outcome: "finalize"; count: number };

/**
 * Record one reviewer's approval. The caller MUST hold the item's row lock
 * (lockSubjectStatus) and have confirmed it is PENDING, so the check-then-insert
 * here cannot race another vote on the same item; the partial unique index is
 * the backstop. Writes the audit row in the same transaction.
 */
export async function castApprovalTx(
  tx: Prisma.TransactionClient,
  input: {
    subject: ReviewSubject;
    reviewerId: string;
    notes: string;
    title: string;
    companyId: string;
    companyName: string;
  },
): Promise<CastResult> {
  const where = { ...subjectWhere(input.subject), voidedAt: null };
  const live = await tx.reviewApproval.findMany({ where, select: { reviewerId: true } });
  if (live.some((a) => a.reviewerId === input.reviewerId)) {
    return { outcome: "duplicate", count: live.length };
  }

  await tx.reviewApproval.create({
    data: {
      ...(input.subject.kind === "application"
        ? { courseApplicationId: input.subject.id }
        : { eventId: input.subject.id }),
      reviewerId: input.reviewerId,
      notes: input.notes.trim() || null,
    },
  });
  const count = live.length + 1;
  const finalized = reachesApproval(count);

  await recordAdminAction(tx, {
    actorUserId: input.reviewerId,
    action: "REVIEW_APPROVAL_RECORDED",
    summary: `Approved ${input.subject.kind === "event" ? "event" : "course"} "${input.title}" (${count} of ${REQUIRED_APPROVALS})${
      finalized ? ", accredited" : ""
    }`,
    details: {
      entity: input.subject.kind,
      entityId: input.subject.id,
      title: input.title,
      companyId: input.companyId,
      companyName: input.companyName,
      approvalCount: count,
      required: REQUIRED_APPROVALS,
      finalized,
    },
  });

  return finalized ? { outcome: "finalize", count } : { outcome: "recorded", count };
}

/** A rejection ends the round: void every live approval on the item. */
export async function voidLiveApprovalsTx(
  tx: Prisma.TransactionClient,
  s: ReviewSubject,
  at: Date,
): Promise<number> {
  const r = await tx.reviewApproval.updateMany({
    where: { ...subjectWhere(s), voidedAt: null },
    data: { voidedAt: at },
  });
  return r.count;
}

export type LiveApproval = {
  reviewerId: string;
  reviewerEmail: string;
  reviewerName: string | null;
  notes: string | null;
  createdAt: Date;
};

/** Live approvals on one item, oldest first, for the detail pages. */
export async function liveApprovalsFor(s: ReviewSubject): Promise<LiveApproval[]> {
  const rows = await prisma.reviewApproval.findMany({
    where: { ...subjectWhere(s), voidedAt: null },
    orderBy: { createdAt: "asc" },
    select: {
      reviewerId: true,
      notes: true,
      createdAt: true,
      reviewer: { select: { email: true, firstName: true, lastName: true } },
    },
  });
  return rows.map((r) => ({
    reviewerId: r.reviewerId,
    reviewerEmail: r.reviewer.email,
    reviewerName: [r.reviewer.firstName, r.reviewer.lastName].filter(Boolean).join(" ") || null,
    notes: r.notes,
    createdAt: r.createdAt,
  }));
}

/** Live approver ids per item, for the queue's tally column. */
export async function liveApproverIds(
  kind: ReviewSubject["kind"],
  ids: string[],
): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  if (ids.length === 0) return out;
  const rows = await prisma.reviewApproval.findMany({
    where:
      kind === "application"
        ? { courseApplicationId: { in: ids }, voidedAt: null }
        : { eventId: { in: ids }, voidedAt: null },
    select: { courseApplicationId: true, eventId: true, reviewerId: true },
  });
  for (const r of rows) {
    const key = (kind === "application" ? r.courseApplicationId : r.eventId) as string;
    out.set(key, [...(out.get(key) ?? []), r.reviewerId]);
  }
  return out;
}
