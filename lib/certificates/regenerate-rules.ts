import { z } from "zod";
import type { Prisma } from "@prisma/client";
import type { CertificateInput } from "@/lib/pdf/certificate";
import type { EventCertificateInput } from "@/lib/pdf/event-certificate";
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

  Event certificates (admin page only; the script does not load the event) print
  the hours stored on the certificate and the sessions credited on it, not
  whatever the event lists today.
*/

export const REGENERATE_REASON_MAX = 500;

// Prisma Decimal, or a plain number or string in tests.
type Hours = { toString(): string } | number | string | null;
const toHours = (h: Hours | undefined) => Number(String(h ?? 0));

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
  // Set when the certificate was issued through the provider API.
  apiCredentialId?: string | null;
  // Event certificates only. Absent when the caller did not load them, and then
  // the certificate is refused.
  ceHours?: Hours;
  attendedSessionIds?: unknown;
  event?: {
    name: string | null;
    eventIdNumber: string | null;
    attendeeLinkToken: string | null;
    sessions: {
      id: string;
      name: string | null;
      durationHours: Hours;
      course: { application: { courseTitle: string | null; ceHours: Hours } } | null;
    }[];
  } | null;
  course: {
    courseIdNumber: string;
    attendeeLinkToken: string | null;
    application: {
      courseTitle: string | null;
      ceHours: Hours;
      deliveryMethod: string | null;
    };
  } | null;
};

/** The sessions credited on an event certificate, in the order they were first
 *  printed. Null when one no longer exists. Empty for full-attendance events. */
function creditedSessions(row: RegenerateCertRow) {
  const ids = Array.isArray(row.attendedSessionIds) ? row.attendedSessionIds : [];
  const byId = new Map(row.event!.sessions.map((s) => [s.id, s]));
  const sessions: { name: string; hours: number }[] = [];
  for (const id of ids) {
    const s = byId.get(String(id));
    if (!s) return null;
    // Same names and hours as at issue (assembleForSubmit, lib/attend/event-quiz.ts).
    sessions.push(
      s.course
        ? { name: s.course.application.courseTitle ?? "Course", hours: toHours(s.course.application.ceHours) }
        : { name: s.name ?? "Session", hours: toHours(s.durationHours) },
    );
  }
  return sessions;
}

export type Regenerable = { ok: true } | { ok: false; error: string };

export function checkRegenerable(row: RegenerateCertRow | null): Regenerable {
  if (!row) return { ok: false, error: "That certificate no longer exists." };
  if (!row.passed) return { ok: false, error: "That is a failed quiz attempt, not a certificate." };
  if (row.supersededAt) {
    return { ok: false, error: "That is a hidden duplicate. Regenerate the copy that is still shown instead." };
  }
  if (row.eventId || !row.course) {
    if (!row.event) return { ok: false, error: "Event certificates cannot be regenerated here." };
    if (!row.event.name?.trim()) return { ok: false, error: "This event has no name, so its certificate cannot be printed." };
    if (!(toHours(row.ceHours) > 0)) {
      return { ok: false, error: "This event certificate has no CE hours recorded, so it cannot be printed." };
    }
    // Leaving the session out would silently change what the attendee was credited for.
    if (!creditedSessions(row)) {
      return {
        ok: false,
        error: "A session on this certificate no longer exists on the event, so it cannot be printed.",
      };
    }
    return { ok: true };
  }
  if (!row.course.application.courseTitle?.trim()) {
    return {
      ok: false,
      error: `${row.course.courseIdNumber} has no course title, so its certificate cannot be printed.`,
    };
  }
  // A blank would print "0.0 CE hours" on an official certificate. One legacy
  // course (ACE-LEG-00078, 56 certificates) was imported with no hours.
  if (!(toHours(row.course.application.ceHours) > 0)) {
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
  emailProps: CertificateIssuedProps;
} & ({ kind: "course"; pdfInput: CertificateInput } | { kind: "event"; pdfInput: EventCertificateInput });

/** What goes on the PDF and in the email. Call only after checkRegenerable passed. */
export function certificateDocument(
  row: RegenerateCertRow,
  links: { baseUrl: string; claimUrl: string },
  /** corrected: the details changed, so the email says it replaces the old copy. */
  { corrected = false }: { corrected?: boolean } = {},
): CertificateDocument {
  // Legacy rows may have no completion date; the issue date is the fallback
  // everywhere else (schema comment on IssuedCertificate.completedAt).
  const completedAt = row.completedAt ?? row.issuedAt;
  const common = {
    attendeeName: row.attendeeName,
    certificateId: row.id,
  };
  const emailCommon = {
    ...common,
    completedAt: completedAt.toLocaleDateString("en-US", {
      month: "long",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    }),
    claimUrl: links.claimUrl,
    resent: !corrected,
    corrected,
  };

  if (row.event) {
    const event = row.event;
    const eventName = event.name!.trim();
    const eventIdNumber = event.eventIdNumber ?? "ACE-EVT";
    const ceHours = toHours(row.ceHours);
    const sessions = creditedSessions(row)!;
    const sessionTotal = sessions.reduce((sum, s) => sum + s.hours, 0);
    return {
      kind: "event",
      pdfPath: `${row.id}.pdf`,
      filename: `${event.eventIdNumber ?? "event"}-certificate.pdf`,
      pdfInput: {
        ...common,
        eventName,
        eventIdNumber,
        ceHours,
        completedAt,
        sessions: sessions.map((s) => s.name),
        // The total is stored on the certificate; session hours are read from the
        // event. If the event was edited since, print the names alone rather than
        // hours that do not add up.
        sessionHours: Math.abs(sessionTotal - ceHours) < 0.005 ? sessions.map((s) => s.hours) : undefined,
        deliveryMethod: row.deliveryMethod,
        licenseNumber: row.licenseNumber,
        companyName: row.company?.name ?? null,
      },
      emailProps: {
        ...emailCommon,
        courseTitle: eventName,
        courseIdNumber: eventIdNumber,
        ceHours,
        verifyUrl: event.attendeeLinkToken
          ? `${links.baseUrl}/attend/event/${event.attendeeLinkToken}`
          : `${links.baseUrl}/verify`,
      },
    };
  }

  const course = row.course!;
  const courseTitle = course.application.courseTitle!.trim();
  const ceHours = toHours(course.application.ceHours);
  return {
    kind: "course",
    pdfPath: `${row.id}.pdf`,
    filename: `${course.courseIdNumber}-certificate.pdf`,
    pdfInput: {
      ...common,
      courseTitle,
      courseIdNumber: course.courseIdNumber,
      ceHours,
      completedAt,
      deliveryMethod: row.deliveryMethod ?? course.application.deliveryMethod,
      licenseNumber: row.licenseNumber,
      companyName: row.company?.name ?? null,
    },
    emailProps: {
      ...emailCommon,
      courseTitle,
      courseIdNumber: course.courseIdNumber,
      ceHours,
      // As at issue (lib/attend/course-delivery.ts): an API student is never
      // sent to our course page.
      verifyUrl: row.apiCredentialId
        ? undefined
        : course.attendeeLinkToken
          ? `${links.baseUrl}/attend/${course.attendeeLinkToken}`
          : `${links.baseUrl}/verify`,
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
