import { z } from "zod";
import type { Prisma } from "@prisma/client";
import type { CertificateInput } from "@/lib/pdf/certificate";
import type { CertificateIssuedProps } from "@/emails/certificate-issued";

/*
  Pure rules for regenerating a certificate PDF. No DB, no storage, no email:
  unit-tested directly. lib/certificates/regenerate.ts applies them for both the
  admin control (/admin/certificates) and the one-off script
  (scripts/regenerate-certificates.ts).

  Why this exists: the legacy import (about 4,800 certificates) brought over the
  records but never a PDF, so those attendees had nothing to download and the
  Certificate Log offered no link. First need: Airway Circle, 2026-12-11.

  The PDF prints the certificate's UUID, never the legacy number: /verify looks
  AADB-issued certificates up by UUID (lib/verify/lookup.ts), so the UUID is the
  ID that verifies.
*/

export const REGENERATE_REASON_MAX = 500;

/** The certificate as regenerate loads it. */
export type RegenerateCertRow = {
  id: string;
  passed: boolean;
  eventId: string | null;
  supersededAt: Date | null;
  attendeeName: string;
  attendeeEmail: string;
  licenseNumber: string | null;
  deliveryMethod: string | null;
  completedAt: Date | null;
  issuedAt: Date;
  legacyCertNumber: string | null;
  certPdfUrl: string | null;
  // Optional so older fixtures still type-check; regenerate.ts always loads it.
  company?: { name: string } | null;
  course: {
    courseIdNumber: string;
    attendeeLinkToken: string | null;
    application: {
      courseTitle: string | null;
      // Prisma Decimal, or a plain number in tests.
      ceHours: { toString(): string } | number | string | null;
      deliveryMethod: string | null;
    };
  } | null;
};

export type Regenerable = { ok: true } | { ok: false; error: string };

export function checkRegenerable(row: RegenerateCertRow | null): Regenerable {
  if (!row) return { ok: false, error: "That certificate no longer exists." };
  if (!row.passed) return { ok: false, error: "That is a failed quiz attempt, not a certificate." };
  if (row.supersededAt) {
    return { ok: false, error: "That is a hidden duplicate. Regenerate the copy that is still shown instead." };
  }
  // Every event certificate is rendered with its PDF at issue; the event
  // renderer needs session data this path does not load.
  if (row.eventId || !row.course) return { ok: false, error: "Event certificates cannot be regenerated here." };
  if (!row.course.application.courseTitle?.trim()) {
    return {
      ok: false,
      error: `${row.course.courseIdNumber} has no course title, so its certificate cannot be printed.`,
    };
  }
  // A blank would print "0.0 CE hours" on an official certificate. One legacy
  // course (ACE-LEG-00078, 56 certificates) was imported with no hours.
  if (!(Number(String(row.course.application.ceHours ?? 0)) > 0)) {
    return {
      ok: false,
      error: `${row.course.courseIdNumber} has no CE hours. Set them with Edit details on the company page first.`,
    };
  }
  return { ok: true };
}

export type CertificateDocument = {
  /** Object path in the certs bucket, the same key attendee issuance uses. */
  pdfPath: string;
  filename: string;
  pdfInput: CertificateInput;
  emailProps: CertificateIssuedProps;
};

/** What goes on the PDF and in the email. Call only after checkRegenerable passed. */
export function certificateDocument(
  row: RegenerateCertRow,
  links: { baseUrl: string; claimUrl: string },
): CertificateDocument {
  const course = row.course!;
  const courseTitle = course.application.courseTitle!.trim();
  const ceHours = Number(String(course.application.ceHours ?? 0));
  // Legacy rows may have no completion date; the issue date is the fallback
  // everywhere else (schema comment on IssuedCertificate.completedAt).
  const completedAt = row.completedAt ?? row.issuedAt;

  return {
    pdfPath: `${row.id}.pdf`,
    filename: `${course.courseIdNumber}-certificate.pdf`,
    pdfInput: {
      attendeeName: row.attendeeName,
      courseTitle,
      courseIdNumber: course.courseIdNumber,
      certificateId: row.id,
      ceHours,
      completedAt,
      deliveryMethod: row.deliveryMethod ?? course.application.deliveryMethod,
      licenseNumber: row.licenseNumber,
      companyName: row.company?.name ?? null,
    },
    emailProps: {
      attendeeName: row.attendeeName,
      courseTitle,
      courseIdNumber: course.courseIdNumber,
      certificateId: row.id,
      ceHours,
      completedAt: completedAt.toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
      }),
      verifyUrl: course.attendeeLinkToken
        ? `${links.baseUrl}/attend/${course.attendeeLinkToken}`
        : `${links.baseUrl}/verify`,
      claimUrl: links.claimUrl,
      resent: true,
    },
  };
}

const regenerateFormSchema = z.object({
  certificateId: z.string().uuid(),
  // A checkbox posts "on" when checked and nothing when not.
  sendEmail: z.preprocess((v) => v === "on" || v === "true", z.boolean()),
  reason: z
    .string()
    .trim()
    .min(1, "Enter a reason for regenerating this certificate.")
    .max(REGENERATE_REASON_MAX, `Keep the reason under ${REGENERATE_REASON_MAX} characters.`),
});
export type RegenerateForm = z.infer<typeof regenerateFormSchema>;

export function parseRegenerateForm(input: {
  certificateId: unknown;
  sendEmail: unknown;
  reason: unknown;
}): { ok: true; data: RegenerateForm } | { ok: false; error: string } {
  const parsed = regenerateFormSchema.safeParse(input);
  if (parsed.success) return { ok: true, data: parsed.data };
  const reasonIssue = parsed.error.issues.find((i) => i.path[0] === "reason");
  return { ok: false, error: reasonIssue?.message ?? "Invalid request." };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The admin search on /admin/certificates: passed certificates that are still
 * shown (hidden duplicates are excluded, like the Certificate Log), matched by
 * attendee email, attendee name, legacy number, or the certificate id when the
 * search is a UUID. Null for a search too short to be worth running.
 */
export function certificateSearchWhere(raw: string): Prisma.IssuedCertificateWhereInput | null {
  const q = raw.trim();
  if (q.length < 2) return null;
  return {
    passed: true,
    supersededAt: null,
    OR: [
      { attendeeEmail: { contains: q, mode: "insensitive" } },
      { attendeeName: { contains: q, mode: "insensitive" } },
      { legacyCertNumber: { equals: q, mode: "insensitive" } },
      ...(UUID_RE.test(q) ? [{ id: q }] : []),
    ],
  };
}
