import "server-only";
import { AdminAuditAction, type Prisma, type PrismaClient } from "@prisma/client";
import {
  REGENERATE_SELECT,
  regenerateCertificate,
  type RegenerateDeps,
  type RegenerateOutcome,
} from "@/lib/certificates/regenerate";
import { checkRegenerable } from "@/lib/certificates/regenerate-rules";
import {
  correctionSummary,
  diffCertificateDetails,
  type CertificateDetails,
  type CorrectForm,
  type DetailChanges,
} from "@/lib/certificates/correct-rules";

/*
  Correct the attendee name, license number or license type on an issued
  certificate, then reissue its PDF. A passed attendee cannot retake the course,
  so this is the only way to fix a typo. It uses no certificate credit and keeps
  the certificate ID.

  The correction and its audit row commit first; the PDF and email follow through
  regenerateCertificate. That way every later failure is recoverable: the record
  is already right, and Regenerate PDF finishes the job. Whatever would stop the
  PDF from printing (no CE hours, for example) is checked before saving.

  Public Verify and the Certificate Log read the row live, so they need nothing.
  ProTrack holds no copy of these fields; it uses the person's own profile.
*/

export type CorrectDeps = Omit<RegenerateDeps, "db"> & {
  db: Pick<PrismaClient, "issuedCertificate" | "$transaction">;
};

export type CorrectOutcome =
  | { status: "refused"; error: string }
  | { status: "failed"; error: string }
  | { status: "saved"; changes: DetailChanges; reissue: RegenerateOutcome };

class CorrectionRefused extends Error {}

export async function correctCertificate(
  deps: CorrectDeps,
  input: CorrectForm & { actorUserId: string },
): Promise<CorrectOutcome> {
  let changes: DetailChanges;
  try {
    changes = await deps.db.$transaction(async (tx) => {
      // Lock first, so the audit row's "from" values are the ones being replaced.
      await tx.$executeRaw`select id from public.issued_certificates where id = ${input.certificateId}::uuid for update`;
      const cert = await tx.issuedCertificate.findUnique({
        where: { id: input.certificateId },
        select: REGENERATE_SELECT,
      });
      const check = checkRegenerable(cert);
      if (!check.ok) throw new CorrectionRefused(check.error);
      const row = cert!;
      const diff = diffCertificateDetails(row, input);
      if (!diff.ok) throw new CorrectionRefused(diff.error);

      const data: Prisma.IssuedCertificateUpdateInput = {};
      for (const key of Object.keys(diff.changes) as (keyof CertificateDetails)[]) {
        // The form requires a name, so only the license fields can be null.
        if (key === "attendeeName") data.attendeeName = input.attendeeName;
        else data[key] = diff.changes[key]!.to;
      }
      await tx.issuedCertificate.update({ where: { id: row.id }, data });

      const courseIdNumber = row.course?.courseIdNumber ?? null;
      const eventIdNumber = row.event?.eventIdNumber ?? null;
      await tx.adminAuditLog.create({
        data: {
          actorUserId: input.actorUserId,
          targetUserId: null,
          action: AdminAuditAction.CERTIFICATE_DETAILS_CORRECTED,
          summary: `Corrected ${row.attendeeEmail}'s certificate on ${courseIdNumber ?? eventIdNumber ?? "an event"} ("${row.company.name}"): ${correctionSummary(diff.changes)}`,
          details: {
            certificateId: row.id,
            courseIdNumber,
            eventIdNumber,
            companyId: row.companyId,
            companyName: row.company.name,
            attendeeEmail: row.attendeeEmail,
            changes: diff.changes,
            reason: input.reason,
          },
        },
      });
      return diff.changes;
    });
  } catch (err) {
    if (err instanceof CorrectionRefused) return { status: "refused", error: err.message };
    return { status: "failed", error: err instanceof Error ? err.message : String(err) };
  }

  const reissue = await regenerateCertificate(deps, {
    certificateId: input.certificateId,
    actorUserId: input.actorUserId,
    sendEmail: input.sendEmail,
    reason: input.reason,
    corrected: true,
  });
  return { status: "saved", changes, reissue };
}
