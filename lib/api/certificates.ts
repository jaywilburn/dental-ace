import "server-only";
import type { NextResponse } from "next/server";
import { z } from "zod";
import type { ApiCaller } from "@/lib/api/authenticate";
import { logFailure } from "@/lib/api/log-failure";
import { apiError, apiJson } from "@/lib/api/respond";
import { PDF_LINK_SECONDS, SAMPLE_CERTIFICATE_ID, sampleCertificate } from "@/lib/api/sample";
import { REGENERATE_SELECT } from "@/lib/certificates/regenerate";
import {
  certificateDocument,
  checkRegenerable,
  type RegenerateCertRow,
} from "@/lib/certificates/regenerate-rules";
import { renderCertificatePdf } from "@/lib/pdf/certificate";
import { prisma } from "@/lib/prisma";
import { createSignedUrl, uploadToStorage } from "@/lib/storage";
import { withStorageTimeLimit } from "@/lib/storage-time-limit";

/*
  A certificate as the provider certificate API returns it, and GET
  /api/v1/certificates/{id}. It covers every course certificate the provider
  can see in its Certificate Log, including those issued through /attend. A
  certificate with no PDF yet gets one here, without an email.
*/

export type ApiCertificate = {
  id: string;
  course_id: string;
  course_title: string;
  provider: string;
  ce_hours: number;
  student_name: string;
  completed_on: string;
  issued_at: string;
  pdf_url: string | null;
  pdf_url_expires_at: string | null;
};

/** Renders and stores the PDF, and returns its path. Throws if it cannot. */
async function storeMissingPdf(cert: RegenerateCertRow): Promise<string> {
  const check = checkRegenerable(cert);
  if (!check.ok) throw new Error(check.error);
  // The links appear only in the email, which is not sent from here.
  const doc = certificateDocument(cert, { baseUrl: "", claimUrl: "" });
  if (doc.kind !== "course") throw new Error("Not a course certificate.");

  const body = await renderCertificatePdf(doc.pdfInput);
  await withStorageTimeLimit(
    uploadToStorage({ kind: "certs", path: doc.pdfPath, body, contentType: "application/pdf" }),
  );
  await prisma.issuedCertificate.update({ where: { id: cert.id }, data: { certPdfUrl: doc.pdfPath } });
  return doc.pdfPath;
}

type PdfLink = Pick<ApiCertificate, "pdf_url" | "pdf_url_expires_at">;
const NO_PDF: PdfLink = { pdf_url: null, pdf_url_expires_at: null };

/** The certificate is valid without its PDF, so a failure here only leaves the link out. */
async function pdfLink(cert: RegenerateCertRow, renderMissing: boolean): Promise<PdfLink> {
  if (!cert.certPdfUrl && !renderMissing) return NO_PDF;
  try {
    const path = cert.certPdfUrl ?? (await storeMissingPdf(cert));
    // Taken before signing, so the link never expires earlier than we say.
    const expiresAt = new Date(Date.now() + PDF_LINK_SECONDS * 1000);
    return {
      pdf_url: await withStorageTimeLimit(createSignedUrl("certs", path, PDF_LINK_SECONDS)),
      pdf_url_expires_at: expiresAt.toISOString(),
    };
  } catch (err) {
    logFailure("[api] no PDF link for a certificate", err);
    return NO_PDF;
  }
}

export async function loadApiCertificate(
  companyId: string,
  certificateId: string,
  /** False right after issuing, when a render has only just failed. */
  { renderMissing = true }: { renderMissing?: boolean } = {},
): Promise<ApiCertificate | null> {
  // Prisma throws on a malformed UUID.
  if (!z.guid().safeParse(certificateId).success) return null;
  const cert = await prisma.issuedCertificate.findFirst({
    // The same certificates as the Certificate Log (lib/certificates/query.ts),
    // without events.
    where: {
      id: certificateId,
      companyId,
      passed: true,
      supersededAt: null,
      eventId: null,
      course: { retiredAt: null },
    },
    select: REGENERATE_SELECT,
  });
  if (!cert?.course) return null;

  const { courseIdNumber, application } = cert.course;
  return {
    id: cert.id,
    course_id: courseIdNumber,
    course_title: application.courseTitle ?? courseIdNumber,
    provider: cert.company.name,
    ce_hours: Number(application.ceHours ?? 0),
    student_name: cert.attendeeName,
    // Legacy rows may have no completion date.
    completed_on: (cert.completedAt ?? cert.issuedAt).toISOString().slice(0, 10),
    issued_at: cert.issuedAt.toISOString(),
    ...(await pdfLink(cert, renderMissing)),
  };
}

export async function certificateResponse(
  caller: ApiCaller,
  certificateId: string,
): Promise<NextResponse> {
  // A TEST credential never reads a real certificate (lib/api/sample.ts).
  if (caller.mode === "TEST") {
    return certificateId === SAMPLE_CERTIFICATE_ID ? apiJson(sampleCertificate()) : apiError("not_found");
  }
  const certificate = await loadApiCertificate(caller.companyId, certificateId);
  return certificate ? apiJson(certificate) : apiError("not_found");
}
