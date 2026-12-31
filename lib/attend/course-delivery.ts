import "server-only";
import { prisma } from "@/lib/prisma";
import type { CourseAttemptInput } from "@/lib/attend/course-attempt";
import { redactEmails } from "@/lib/attend/email-typo";
import { appBaseUrl } from "@/lib/app-url";
import { renderCertificatePdf } from "@/lib/pdf/certificate";
import { uploadToStorage } from "@/lib/storage";
import { withStorageTimeLimit } from "@/lib/storage-time-limit";
import { sendEmail } from "@/lib/email/send";
import { signCertClaimToken } from "@/lib/protrack/cert-claim-token";
import CertificateIssuedEmail from "@/emails/certificate-issued";

/*
  Delivery of a certificate that recordCourseAttempt has already committed:
  render, store, email. Best-effort, and neither function ever throws: the
  certificate exists whatever happens here. Each stage is isolated so a render
  or storage failure can never silently suppress the certificate email; the
  attendee still gets the verify and ProTrack claim links, just without the
  attachment.
*/

export type CertificateDelivery = Pick<
  CourseAttemptInput,
  "course" | "attendee" | "courseFormat" | "completedAt"
> & {
  certificateId: string;
  /** Issued through the provider API rather than our own attendee page. */
  viaApi: boolean;
};

/** Why a stage failed, for the log. Any address is taken out: the error may quote one. */
function reason(err: unknown): string {
  return redactEmails(err instanceof Error ? err.message : String(err));
}

/**
 * `pdf` is null when the render failed. `pdfPath` is null unless the file was
 * stored and its path saved on the certificate.
 */
export async function renderAndStoreCertificate(
  d: CertificateDelivery,
): Promise<{ pdf: Buffer | null; pdfPath: string | null }> {
  const { course, attendee, certificateId } = d;

  let pdf: Buffer;
  try {
    pdf = await renderCertificatePdf({
      attendeeName: attendee.name,
      courseTitle: course.application.courseTitle ?? "Accredited Course",
      courseIdNumber: course.courseIdNumber,
      certificateId,
      ceHours: Number(course.application.ceHours ?? 0),
      completedAt: d.completedAt,
      deliveryMethod: d.courseFormat,
      licenseNumber: attendee.licenseNumber,
      companyName: course.company.name,
    });
  } catch (err) {
    console.error(`[course-delivery] PDF render failed for certificate ${certificateId}: ${reason(err)}`);
    return { pdf: null, pdfPath: null };
  }

  const pdfPath = `${certificateId}.pdf`;
  try {
    // An upload that finishes after the limit leaves certPdfUrl empty, so the
    // next download through the API stores the file again.
    await withStorageTimeLimit(
      uploadToStorage({ kind: "certs", path: pdfPath, body: pdf, contentType: "application/pdf" }),
    );
    await prisma.issuedCertificate.update({
      where: { id: certificateId },
      data: { certPdfUrl: pdfPath },
    });
  } catch (err) {
    // The email can still attach the bytes we hold.
    console.error(`[course-delivery] PDF storage failed for certificate ${certificateId}: ${reason(err)}`);
    return { pdf, pdfPath: null };
  }
  return { pdf, pdfPath };
}

export async function emailCertificate(d: CertificateDelivery, pdf: Buffer | null): Promise<void> {
  const { course, attendee, certificateId } = d;
  try {
    const appBase = appBaseUrl();
    const emailProps = {
      attendeeName: attendee.name,
      courseTitle: course.application.courseTitle ?? "Accredited Course",
      courseIdNumber: course.courseIdNumber,
      certificateId,
      ceHours: Number(course.application.ceHours ?? 0),
      completedAt: d.completedAt.toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
      }),
      // An API student took the quiz on the provider's website and must not be
      // sent to ours.
      verifyUrl: d.viaApi ? undefined : `${appBase}/attend/${course.attendeeLinkToken}`,
      // Signed claim link (mailed only to the attendee's address, so clicking it
      // proves inbox control). Adds this cert to the matching ProTrack account, or
      // routes to sign-up if none exists yet. See app/api/protrack/claim-certificate.
      claimUrl: `${appBase}/api/protrack/claim-certificate?token=${signCertClaimToken(certificateId)}`,
    };
    await sendEmail({
      // RAW entered address. The lowercased copy is for storage and matching
      // only and must never become the recipient.
      to: attendee.email,
      subject: CertificateIssuedEmail.subject(emailProps),
      react: CertificateIssuedEmail(emailProps),
      attachments: pdf
        ? [{ filename: `${course.courseIdNumber}-certificate.pdf`, content: pdf }]
        : undefined,
    });
  } catch (err) {
    console.error(`[course-delivery] email send FAILED for certificate ${certificateId}: ${reason(err)}`);
  }
}
