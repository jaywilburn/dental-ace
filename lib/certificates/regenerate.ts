import "server-only";
import type { ReactElement } from "react";
import { AdminAuditAction, type Prisma, type PrismaClient } from "@prisma/client";
import { renderCertificatePdf } from "@/lib/pdf/certificate";
import { renderEventCertificatePdf } from "@/lib/pdf/event-certificate";
import { signCertClaimToken } from "@/lib/protrack/cert-claim-token";
import CertificateIssuedEmail from "@/emails/certificate-issued";
import { certificateDocument, checkRegenerable } from "@/lib/certificates/regenerate-rules";

/*
  Regenerate a certificate's PDF: render it, store it, optionally email it to
  the attendee, then set cert_pdf_url and write one CERTIFICATE_REGENERATED
  audit row in the same transaction.

  Shared by the admin controls (regenerate-actions.ts, and correct.ts after a
  correction) and the one-off script (scripts/regenerate-certificates.ts).
  Storage and email come in as deps because the script cannot use the app's helpers (it runs with its own
  Prisma client, storage client and Resend client, like the other scripts).

  Order matters. The PDF is stored before anything is sent, so a certificate an
  attendee received always exists in storage. The audit row is written last, so
  it records whether the email really went. A failed email keeps the stored PDF
  and says so; the admin can send again.

  Email goes only to the address on the record. The ProTrack claim link in it is
  safe only because it reaches that inbox (app/api/protrack/claim-certificate).
*/

/** Everything checkRegenerable and certificateDocument read, course or event. */
export const REGENERATE_SELECT = {
  id: true,
  passed: true,
  eventId: true,
  supersededAt: true,
  attendeeName: true,
  attendeeEmail: true,
  licenseNumber: true,
  licenseType: true,
  deliveryMethod: true,
  completedAt: true,
  issuedAt: true,
  legacyCertNumber: true,
  certPdfUrl: true,
  companyId: true,
  apiCredentialId: true,
  company: { select: { name: true } },
  course: {
    select: {
      courseIdNumber: true,
      attendeeLinkToken: true,
      application: { select: { courseTitle: true, ceHours: true, deliveryMethod: true } },
    },
  },
  ceHours: true,
  attendedSessionIds: true,
  event: {
    select: {
      name: true,
      eventIdNumber: true,
      attendeeLinkToken: true,
      sessions: {
        select: {
          id: true,
          name: true,
          durationHours: true,
          course: { select: { application: { select: { courseTitle: true, ceHours: true } } } },
        },
      },
    },
  },
} satisfies Prisma.IssuedCertificateSelect;

export type RegenerateDeps = {
  db: Pick<PrismaClient, "issuedCertificate" | "$transaction">;
  uploadPdf: (path: string, pdf: Buffer) => Promise<void>;
  sendEmail: (args: {
    to: string;
    subject: string;
    react: ReactElement;
    attachments: { filename: string; content: Buffer }[];
  }) => Promise<void>;
  /** Origin for the links in the email, e.g. https://www.dentalace.org. */
  baseUrl: string;
};

export type RegenerateInput = {
  certificateId: string;
  actorUserId: string;
  sendEmail: boolean;
  reason: string;
  /** The details were just corrected (lib/certificates/correct.ts): the email says it replaces the old copy. */
  corrected?: boolean;
  /** Send the email to this address only, with a [TEST] subject, and write nothing. */
  previewTo?: string;
};

export type RegenerateOutcome =
  | { status: "refused"; error: string }
  | { status: "failed"; error: string }
  | { status: "preview_sent"; to: string }
  // The email outcome is known but the final write failed: nothing records it,
  // and cert_pdf_url is unset. Retrying would email the attendee again.
  | { status: "unrecorded"; attendeeEmail: string; emailed: boolean; error: string }
  | {
      status: "done";
      certificateId: string;
      attendeeEmail: string;
      hadPdf: boolean;
      emailed: boolean;
      emailError?: string;
    };

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

export async function regenerateCertificate(
  deps: RegenerateDeps,
  input: RegenerateInput,
): Promise<RegenerateOutcome> {
  const row = await deps.db.issuedCertificate.findUnique({
    where: { id: input.certificateId },
    select: REGENERATE_SELECT,
  });

  const check = checkRegenerable(row);
  if (!check.ok) return { status: "refused", error: check.error };
  const cert = row!;

  const doc = certificateDocument(
    cert,
    {
      baseUrl: deps.baseUrl,
      claimUrl: `${deps.baseUrl}/api/protrack/claim-certificate?token=${signCertClaimToken(cert.id)}`,
    },
    { corrected: input.corrected },
  );
  const subject = CertificateIssuedEmail.subject(doc.emailProps);
  let pdf: Buffer;
  try {
    pdf = await (doc.kind === "event"
      ? renderEventCertificatePdf(doc.pdfInput)
      : renderCertificatePdf(doc.pdfInput));
  } catch (err) {
    return { status: "failed", error: `The PDF could not be created: ${errorText(err)}` };
  }
  const attachments = [{ filename: doc.filename, content: pdf }];

  if (input.previewTo) {
    await deps.sendEmail({
      to: input.previewTo,
      subject: `[TEST for ${cert.attendeeEmail}] ${subject}`,
      react: CertificateIssuedEmail(doc.emailProps),
      attachments,
    });
    return { status: "preview_sent", to: input.previewTo };
  }

  try {
    await deps.uploadPdf(doc.pdfPath, pdf);
  } catch (err) {
    return { status: "failed", error: `The PDF could not be stored: ${errorText(err)}` };
  }

  let emailed = false;
  let emailError: string | undefined;
  if (input.sendEmail) {
    try {
      await deps.sendEmail({
        to: cert.attendeeEmail,
        subject,
        react: CertificateIssuedEmail(doc.emailProps),
        attachments,
      });
      emailed = true;
    } catch (err) {
      emailError = errorText(err);
    }
  }

  const hadPdf = cert.certPdfUrl !== null;
  const courseIdNumber = cert.course?.courseIdNumber ?? null;
  const eventIdNumber = cert.event?.eventIdNumber ?? null;
  try {
    await deps.db.$transaction(async (tx) => {
      await tx.issuedCertificate.update({ where: { id: cert.id }, data: { certPdfUrl: doc.pdfPath } });
      await tx.adminAuditLog.create({
        data: {
          actorUserId: input.actorUserId,
          // Attendees have no account; identity lives in details.
          targetUserId: null,
          action: AdminAuditAction.CERTIFICATE_REGENERATED,
          summary: `${hadPdf ? "Regenerated" : "Generated"} the certificate PDF for ${cert.attendeeEmail} on ${doc.emailProps.courseIdNumber} ("${cert.company.name}")${
            input.sendEmail ? (emailed ? " and emailed it" : "; the email failed") : ""
          }`,
          details: {
            certificateId: cert.id,
            legacyCertNumber: cert.legacyCertNumber,
            courseIdNumber,
            eventIdNumber,
            companyId: cert.companyId,
            // companyName is the shared key the audit log links a company by.
            companyName: cert.company.name,
            attendeeEmail: cert.attendeeEmail,
            hadPdf,
            emailed,
            ...(emailError ? { emailError } : {}),
            reason: input.reason,
          },
        },
      });
    });
  } catch (err) {
    return { status: "unrecorded", attendeeEmail: cert.attendeeEmail, emailed, error: errorText(err) };
  }

  return {
    status: "done",
    certificateId: cert.id,
    attendeeEmail: cert.attendeeEmail,
    hadPdf,
    emailed,
    ...(emailError ? { emailError } : {}),
  };
}
