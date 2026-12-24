"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/auth/session";
import { appRegenerateDeps } from "@/lib/certificates/regenerate-deps";
import { regenerateCertificate, type RegenerateOutcome } from "@/lib/certificates/regenerate";
import { parseRegenerateForm } from "@/lib/certificates/regenerate-rules";

/*
  Admin "Generate PDF" on /admin/certificates. Runs the shared core
  (lib/certificates/regenerate.ts) with the app's storage and email helpers,
  then returns to the admin's search with a message saying exactly what
  happened, including an email that failed after the PDF was stored.
*/

const PAGE = "/admin/certificates";

function message(outcome: RegenerateOutcome): { ok: string } | { error: string } {
  switch (outcome.status) {
    case "refused":
    case "failed":
      return { error: outcome.error };
    case "preview_sent":
      // The admin form never sends a preview.
      return { error: "Unexpected preview result." };
    case "unrecorded":
      return {
        error: outcome.emailed
          ? `The certificate was emailed to ${outcome.attendeeEmail}, but saving the record failed (${outcome.error}). Do not try again; tell the developer.`
          : `The PDF was stored, but saving the record failed (${outcome.error}). No email was sent. Tell the developer.`,
      };
    case "done": {
      if (outcome.emailError) {
        return {
          error: `The PDF was created, but the email to ${outcome.attendeeEmail} failed (${outcome.emailError}). Try again.`,
        };
      }
      const verb = outcome.hadPdf ? "regenerated" : "created";
      return outcome.emailed
        ? { ok: `Certificate PDF ${verb} and emailed to ${outcome.attendeeEmail}.` }
        : { ok: `Certificate PDF ${verb}. No email was sent.` };
    }
  }
}

export async function regenerateCertificateAction(formData: FormData) {
  const admin = await requireStaff("ADMIN");
  const parsed = parseRegenerateForm({
    certificateId: formData.get("certificateId"),
    sendEmail: formData.get("sendEmail"),
    reason: formData.get("reason"),
  });
  // The admin's search, carried back so the page reopens on the same results.
  const rawQ = formData.get("q");
  const q = typeof rawQ === "string" ? rawQ.trim().slice(0, 200) : "";

  const result = parsed.ok
    ? message(
        await regenerateCertificate(
          appRegenerateDeps(),
          {
            certificateId: parsed.data.certificateId,
            actorUserId: admin.id,
            sendEmail: parsed.data.sendEmail,
            reason: parsed.data.reason,
          },
        ),
      )
    : { error: parsed.error };

  revalidatePath(PAGE);
  redirect(`${PAGE}?${new URLSearchParams({ q, ...result })}`);
}
