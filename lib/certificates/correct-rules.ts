import { z } from "zod";
import { REGENERATE_REASON_MAX } from "@/lib/certificates/regenerate-rules";

/*
  Pure rules for "Correct details" on /admin/certificates: parse the form, work
  out what changed, and word the audit summary. lib/certificates/correct.ts
  applies them.

  The attendee email is deliberately not here. It decides who receives the signed
  ProTrack claim link, so changing it hands the certificate to another inbox.
*/

/** The license types the attendee forms offer. */
export const LICENSE_TYPES = [
  { value: "RDH", label: "Dental Hygienist (RDH)" },
  { value: "DDS/DMD", label: "Dentist (DDS / DMD)" },
  { value: "DA", label: "Dental Assistant (DA)" },
  { value: "Other", label: "Other" },
] as const;

export type CertificateDetails = {
  attendeeName: string;
  licenseNumber: string | null;
  licenseType: string | null;
};

export type DetailChanges = Partial<Record<keyof CertificateDetails, { from: string | null; to: string | null }>>;

export const DETAIL_LABEL: Record<keyof CertificateDetails, string> = {
  attendeeName: "attendee name",
  licenseNumber: "license number",
  licenseType: "license type",
};

const blankToNull = (v: string | null) => v?.trim() || null;

// Required strings: a missing field is a broken request, never "clear this value".
// Length limits match the attendee form (lib/attend/schemas.ts).
const correctFormSchema = z.object({
  certificateId: z.string().uuid(),
  attendeeName: z
    .string()
    .trim()
    .min(2, "Enter the attendee's full name.")
    .max(200, "Attendee name is too long."),
  licenseNumber: z.string().trim().max(100, "License number is too long.").transform(blankToNull),
  licenseType: z.string().trim().max(100, "License type is too long.").transform(blankToNull),
  sendEmail: z.preprocess((v) => v === "on" || v === "true", z.boolean()),
  reason: z
    .string()
    .trim()
    .min(1, "Enter a reason for this correction.")
    .max(REGENERATE_REASON_MAX, `Keep the reason under ${REGENERATE_REASON_MAX} characters.`),
});
export type CorrectForm = z.infer<typeof correctFormSchema>;

export function parseCorrectForm(
  input: Record<keyof CorrectForm, unknown>,
): { ok: true; data: CorrectForm } | { ok: false; error: string } {
  const parsed = correctFormSchema.safeParse(input);
  if (parsed.success) return { ok: true, data: parsed.data };
  // Length problems carry our wording; anything else is a tampered request.
  const issue = parsed.error.issues.find((i) => i.code === "too_small" || i.code === "too_big");
  return { ok: false, error: issue?.message ?? "Invalid request." };
}

export function diffCertificateDetails(
  current: CertificateDetails,
  next: CertificateDetails,
): { ok: true; changes: DetailChanges } | { ok: false; error: string } {
  const changes: DetailChanges = {};
  for (const key of Object.keys(DETAIL_LABEL) as (keyof CertificateDetails)[]) {
    const from = blankToNull(current[key]);
    const to = blankToNull(next[key]);
    if (from !== to) changes[key] = { from, to };
  }
  // A few stored types are not on the list ("DDS"). Keeping one is fine;
  // introducing one is not.
  const type = changes.licenseType?.to;
  if (type && !LICENSE_TYPES.some((t) => t.value === type)) {
    return { ok: false, error: "Choose a license type from the list." };
  }
  if (Object.keys(changes).length === 0) {
    return { ok: false, error: "Nothing changed, so nothing was saved or sent." };
  }
  return { ok: true, changes };
}

const show = (v: string | null) => (v === null ? "none" : `"${v}"`);

/** e.g. `license number from "12345" to "54321"`. */
export function correctionSummary(changes: DetailChanges): string {
  return (Object.keys(changes) as (keyof CertificateDetails)[])
    .map((key) => `${DETAIL_LABEL[key]} from ${show(changes[key]!.from)} to ${show(changes[key]!.to)}`)
    .join(", ");
}
