"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { appBaseUrl } from "@/lib/app-url";
import { sendEmail } from "@/lib/email/send";
import ApplicationApprovedEmail from "@/emails/application-approved";
import ApplicationRejectedEmail from "@/emails/application-rejected";
import {
  applicationDataReadSchema,
  type ApplicationDataRead,
} from "@/lib/forms/application/schemas";
import { accreditApplicationTx, renderCourseAssets } from "@/lib/reviewer/accredit";
import {
  castApprovalTx,
  lockSubjectStatus,
  requireCommitteeReviewer,
  voidLiveApprovalsTx,
} from "@/lib/reviewer/committee";

/*
  Approve / reject server actions invoked from the reviewer detail page.

  Committee approval (AADB, 2026-12): Approve casts one committee member's vote
  (lib/reviewer/committee.ts). Only the vote that brings the item to
  REQUIRED_APPROVALS accredits it; earlier votes leave it PENDING in the queue
  for the rest of the committee. Admins do not vote. One Reject decides and
  voids the round's approvals.

  The accrediting approval generates the Course ID, QR code PNG, approval letter PDF, persists
  an accredited_courses row, transitions the application to APPROVED, and
  fires the approval email with attachments. The accreditation core is shared
  with event approval via lib/reviewer/accredit.ts.

  Reject sets REJECTED with the reviewer's notes and sends the rejection
  email. Credit is NOT refunded.
*/

export async function approveApplication(formData: FormData) {
  const applicationId = String(formData.get("applicationId") ?? "");
  const reviewerNotes = String(formData.get("reviewerNotes") ?? "");
  if (!applicationId) throw new Error("applicationId required");
  const reviewer = await requireCommitteeReviewer(`/reviewer/${applicationId}`);

  const application = await prisma.courseApplication.findUnique({
    where: { id: applicationId },
    include: { company: { select: { id: true, name: true, users: { select: { email: true }, take: 1 } } } },
  });
  if (!application) throw new Error("Application not found");
  if (application.status !== "PENDING") redirect(`/reviewer/${applicationId}?error=already_decided`);

  // Tolerant read schema: applications submitted before the 2026-06 form
  // changes must stay approvable despite retired enum values / removed fields.
  const parsed = applicationDataReadSchema.safeParse(application.applicationData);
  if (!parsed.success) {
    throw new Error(`Application data invalid: ${parsed.error.message}`);
  }
  const data: ApplicationDataRead = parsed.data;

  const approvedAt = new Date();
  const expiresAt = new Date(approvedAt);
  expiresAt.setFullYear(expiresAt.getFullYear() + 3);
  const year = approvedAt.getFullYear();
  const appBase = appBaseUrl();

  // 1) Record the vote and, on the accrediting vote, commit the DB transition
  //    in the same transaction. The Course ID is generated UNDER a year-scoped
  //    advisory lock so two reviewers can't compute the same id; the row lock
  //    after it serializes votes on this application, so two concurrent
  //    "third" votes cannot both accredit.
  const tally = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`select pg_advisory_xact_lock(${year})`;
    const status = await lockSubjectStatus(tx, { kind: "application", id: application.id });
    if (status !== "PENDING") return { outcome: "closed" as const };

    const vote = await castApprovalTx(tx, {
      subject: { kind: "application", id: application.id },
      reviewerId: reviewer.id,
      notes: reviewerNotes,
      title: data.courseTitle,
      companyId: application.companyId,
      companyName: application.company.name,
    });
    if (vote.outcome !== "finalize") return vote;

    const accredited = await accreditApplicationTx(tx, {
      application: {
        id: application.id,
        companyId: application.companyId,
        renewalOfCourseId: application.renewalOfCourseId,
      },
      data,
      reviewerId: reviewer.id,
      reviewerNotes,
      approvedAt,
      expiresAt,
      year,
    });
    return { outcome: "finalize" as const, count: vote.count, result: accredited };
  });

  if (tally.outcome === "closed") redirect(`/reviewer/${applicationId}?error=already_decided`);
  if (tally.outcome === "duplicate") redirect(`/reviewer/${applicationId}?error=already_voted`);
  if (tally.outcome === "recorded") {
    revalidatePath("/reviewer");
    redirect(`/reviewer?just=voted&count=${tally.count}`);
  }
  const result = tally.result;
  const courseIdNumber = result.courseIdNumber;

  // 2) Render + upload assets AFTER commit (non-fatal; My Courses self-heals).
  const { qrPng, letterPdf } = await renderCourseAssets({
    applicationId: application.id,
    courseIdNumber,
    attendeeLinkToken: result.attendeeLinkToken,
    qrStoragePath: result.qrStoragePath,
    pdfStoragePath: result.pdfStoragePath,
    companyName: application.company.name,
    courseTitle: data.courseTitle,
    ceHours: data.ceCreditHours,
    deliveryMethod: data.deliveryFormat,
    approvedAt,
    expiresAt,
    withQr: true,
  });

  // Approval email — log mode unless Resend is configured.
  const customerEmail = application.company.users[0]?.email;
  if (customerEmail) {
    try {
      const emailProps = {
        companyName: application.company.name,
        courseTitle: data.courseTitle,
        courseIdNumber,
        ceHours: data.ceCreditHours,
        approvedAt: approvedAt.toLocaleDateString("en-US", {
          month: "long",
          day: "numeric",
          year: "numeric",
        }),
        expiresAt: expiresAt.toLocaleDateString("en-US", {
          month: "long",
          day: "numeric",
          year: "numeric",
        }),
        myCoursesUrl: `${appBase}/company/courses`,
        buyCertsUrl: `${appBase}/company/buy/certs`,
      };
      await sendEmail({
        to: customerEmail,
        subject: ApplicationApprovedEmail.subject(emailProps),
        react: ApplicationApprovedEmail(emailProps),
        // If asset rendering failed, send the approval email without
        // attachments; the deliverables stay downloadable from My Courses.
        attachments:
          qrPng && letterPdf
            ? [
                { filename: `${courseIdNumber}-approval-letter.pdf`, content: letterPdf },
                { filename: `${courseIdNumber}-attendee-qr.png`, content: qrPng },
              ]
            : undefined,
      });
    } catch (err) {
      console.error("[approveApplication] email failed", err);
    }
  }

  revalidatePath("/reviewer");
  revalidatePath("/reviewer/approved");
  revalidatePath("/company/courses");
  redirect("/reviewer?just=approved");
}

export async function rejectApplication(formData: FormData) {
  const applicationId = String(formData.get("applicationId") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  if (!applicationId) throw new Error("applicationId required");
  const reviewer = await requireCommitteeReviewer(`/reviewer/${applicationId}`);
  if (reason.length < 10) {
    redirect(`/reviewer/${applicationId}?error=reason_required`);
  }

  const application = await prisma.courseApplication.findUnique({
    where: { id: applicationId },
    include: { company: { select: { name: true, users: { select: { email: true }, take: 1 } } } },
  });
  if (!application) throw new Error("Application not found");
  if (application.status !== "PENDING") redirect(`/reviewer/${applicationId}?error=already_decided`);

  const parsed = applicationDataReadSchema.safeParse(application.applicationData);
  const courseTitle = parsed.success ? parsed.data.courseTitle : "(unknown course)";

  // One rejection decides, and it ends the round: the approvals already cast
  // are voided in the same transaction, so a reopened or resubmitted item
  // starts again at zero. Guarded on PENDING so it cannot race the accrediting
  // vote.
  const rejectedAt = new Date();
  const rejected = await prisma.$transaction(async (tx) => {
    const updated = await tx.courseApplication.updateMany({
      where: { id: applicationId, status: "PENDING" },
      data: {
        status: "REJECTED",
        reviewedById: reviewer.id,
        reviewedAt: rejectedAt,
        reviewerNotes: reason,
      },
    });
    if (updated.count !== 1) return false;
    await voidLiveApprovalsTx(tx, { kind: "application", id: applicationId }, rejectedAt);
    return true;
  });
  if (!rejected) redirect(`/reviewer/${applicationId}?error=already_decided`);

  const customerEmail = application.company.users[0]?.email;
  if (customerEmail) {
    try {
      const emailProps = {
        companyName: application.company.name,
        courseTitle,
        submittedAt: (application.submittedAt ?? application.createdAt).toLocaleDateString(
          "en-US",
          { month: "long", day: "numeric", year: "numeric" },
        ),
        decisionAt: rejectedAt.toLocaleDateString("en-US", {
          month: "long",
          day: "numeric",
          year: "numeric",
        }),
        reviewerFeedback: reason,
        // Deep link to where the Revise and resubmit button lives. appBaseUrl,
        // never the request Host, per the CLAUDE.md outbound-link rule.
        revisionUrl: `${appBaseUrl()}/company/applications/${applicationId}`,
      };
      await sendEmail({
        to: customerEmail,
        subject: ApplicationRejectedEmail.subject(emailProps),
        react: ApplicationRejectedEmail(emailProps),
      });
    } catch (err) {
      console.error("[rejectApplication] email failed", err);
    }
  }

  revalidatePath("/reviewer");
  revalidatePath("/reviewer/rejected");
  redirect("/reviewer?just=rejected");
}
