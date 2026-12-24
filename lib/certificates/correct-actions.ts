"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/auth/session";
import { correctCertificate, type CorrectOutcome } from "@/lib/certificates/correct";
import { appRegenerateDeps } from "@/lib/certificates/regenerate-deps";
import { DETAIL_LABEL, parseCorrectForm, type CertificateDetails } from "@/lib/certificates/correct-rules";

/*
  Admin "Correct details" on /admin/certificates. Runs lib/certificates/correct.ts,
  then returns to the admin's search with a message saying what was saved and
  whether the attendee has the new copy.
*/

const PAGE = "/admin/certificates";

function message(outcome: CorrectOutcome): { ok: string } | { error: string } {
  if (outcome.status === "refused") return { error: outcome.error };
  if (outcome.status === "failed") {
    return { error: `The correction was not saved (${outcome.error}). Nothing was sent.` };
  }
  const labels = (Object.keys(outcome.changes) as (keyof CertificateDetails)[]).map((k) => DETAIL_LABEL[k]);
  const fixed = `Corrected the ${labels.join(" and ")}`;
  const r = outcome.reissue;
  switch (r.status) {
    case "done":
      if (r.emailError) {
        return {
          error: `${fixed} and saved a new PDF, but the email to ${r.attendeeEmail} failed (${r.emailError}). Use Regenerate PDF to send it.`,
        };
      }
      return r.emailed
        ? { ok: `${fixed}. The new certificate was emailed to ${r.attendeeEmail}.` }
        : { ok: `${fixed} and saved a new PDF. No email was sent.` };
    case "unrecorded":
      return {
        error: r.emailed
          ? `${fixed} and emailed the new certificate to ${r.attendeeEmail}, but recording it failed (${r.error}). Do not send it again; tell the developer.`
          : `${fixed} and stored a new PDF, but recording it failed (${r.error}). No email was sent. Tell the developer.`,
      };
    case "refused":
    case "failed":
      return {
        error: `${fixed}, but the certificate PDF still shows the old details (${r.error}). Use Regenerate PDF to finish.`,
      };
    case "preview_sent":
      // The admin form never sends a preview.
      return { error: "Unexpected preview result." };
  }
}

export async function correctCertificateAction(formData: FormData) {
  const admin = await requireStaff("ADMIN");
  const parsed = parseCorrectForm({
    certificateId: formData.get("certificateId"),
    attendeeName: formData.get("attendeeName"),
    licenseNumber: formData.get("licenseNumber"),
    licenseType: formData.get("licenseType"),
    sendEmail: formData.get("sendEmail"),
    reason: formData.get("reason"),
  });
  // The admin's search, carried back so the page reopens on the same results.
  const rawQ = formData.get("q");
  const q = typeof rawQ === "string" ? rawQ.trim().slice(0, 200) : "";

  const result = parsed.ok
    ? message(await correctCertificate(appRegenerateDeps(), { ...parsed.data, actorUserId: admin.id }))
    : { error: parsed.error };

  revalidatePath(PAGE);
  redirect(`${PAGE}?${new URLSearchParams({ q, ...result })}`);
}
