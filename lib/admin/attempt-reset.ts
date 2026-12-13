"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { AdminAuditAction } from "@prisma/client";
import { requireStaff } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { recordAdminAction } from "@/lib/admin/audit";
import { parseResetAttemptsForm } from "@/lib/admin/attempt-reset-rules";

/*
  Admin "Reset attempts". An attendee gets the original attempt plus two retakes
  (lib/attend/lockout.ts) and is then locked out of that course or event for
  good. This gives a locked-out attendee fresh attempts, admin-only (AADB
  decides who gets another try; hosts ask AADB).

  Attempts are reset, never deleted: the attendee's failed rows get
  attempt_reset_at stamped, and the attendee actions' prior-attempt queries
  skip stamped rows. The rows stay, so the attempt history and any survey
  answers on them (survey export) survive.

  One transaction with a row lock on the company, the same lock certificate
  issuance takes, so a reset cannot interleave with a pass: re-check under the
  lock that the attendee has not passed, stamp their un-reset failed rows,
  refuse if there were none, and write an ATTENDEE_ATTEMPTS_RESET audit row.

  First need (2026-12-08): two attendees of UpLevel Partners' Dental Leadership
  Collective Retreat (ACE-EVT-2026-00025) failed twice on 2026-10-02.
*/

const PAGE = "/admin/attempts";

class ResetError extends Error {}

export async function resetAttendeeAttempts(formData: FormData) {
  const admin = await requireStaff("ADMIN");
  const parsed = parseResetAttemptsForm({
    scope: formData.get("scope"),
    targetId: formData.get("targetId"),
    attendeeEmail: formData.get("attendeeEmail"),
    reason: formData.get("reason"),
  });

  try {
    if (!parsed.ok) throw new ResetError(parsed.error);
    const { scope, targetId, attendeeEmail, reason } = parsed.data;

    // Who owns the course or event, plus the names the audit row records.
    const target =
      scope === "event"
        ? await prisma.event.findUnique({
            where: { id: targetId },
            select: { companyId: true, name: true, eventIdNumber: true, company: { select: { name: true } } },
          })
        : await prisma.accreditedCourse.findUnique({
            where: { id: targetId },
            select: {
              companyId: true,
              courseIdNumber: true,
              application: { select: { courseTitle: true } },
              company: { select: { name: true } },
            },
          });
    if (!target) throw new ResetError(`That ${scope} no longer exists.`);
    const title = "name" in target ? target.name : target.application.courseTitle;
    const idNumber = "eventIdNumber" in target ? target.eventIdNumber : target.courseIdNumber;

    const scopeWhere = scope === "event" ? { eventId: targetId } : { courseId: targetId };
    const emailWhere = { equals: attendeeEmail, mode: "insensitive" as const };

    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`select id from public.companies where id = ${target.companyId}::uuid for update`;
      const passed = await tx.issuedCertificate.findFirst({
        where: { ...scopeWhere, attendeeEmail: emailWhere, passed: true },
        select: { id: true },
      });
      if (passed) throw new ResetError("This attendee already passed, so there is nothing to reset.");

      const { count } = await tx.issuedCertificate.updateMany({
        where: { ...scopeWhere, attendeeEmail: emailWhere, passed: false, attemptResetAt: null },
        data: { attemptResetAt: new Date() },
      });
      if (count === 0) throw new ResetError("This attendee has no attempts to reset.");

      await recordAdminAction(tx, {
        actorUserId: admin.id,
        // Attendees have no account; identity lives in details.
        targetUserId: null,
        action: AdminAuditAction.ATTENDEE_ATTEMPTS_RESET,
        summary: `Reset ${count} failed attempt${count === 1 ? "" : "s"} for ${attendeeEmail} on ${scope} ${idNumber ?? title} ("${target.company.name}")`,
        details: {
          scope,
          targetId,
          idNumber,
          title,
          companyId: target.companyId,
          // companyName is the shared key the audit log links a company by.
          companyName: target.company.name,
          attendeeEmail,
          rowsReset: count,
          reason,
        },
      });
    });
  } catch (err) {
    if (err instanceof ResetError) redirect(`${PAGE}?error=${encodeURIComponent(err.message)}`);
    throw err;
  }

  revalidatePath(PAGE);
  redirect(`${PAGE}?ok=reset`);
}
