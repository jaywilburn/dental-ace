import "server-only";
import { prisma } from "@/lib/prisma";
import { uploadToStorage } from "@/lib/storage";
import { sendEmail } from "@/lib/email/send";
import { appBaseUrl } from "@/lib/app-url";
import type { RegenerateDeps } from "@/lib/certificates/regenerate";

/** The app's database, storage and email, for the admin Regenerate and Correct actions. */
export function appRegenerateDeps(): RegenerateDeps & { db: typeof prisma } {
  return {
    db: prisma,
    uploadPdf: async (path, pdf) => {
      await uploadToStorage({ kind: "certs", path, body: pdf, contentType: "application/pdf" });
    },
    // Without a key the app helper only logs and returns normally, which
    // would record an email that never went (local dev runs against the
    // live database with RESEND_API_KEY unset). Count that as a failure.
    sendEmail: async (args) => {
      if (!process.env.RESEND_API_KEY) {
        throw new Error("Email is in log mode (no RESEND_API_KEY), so nothing was sent.");
      }
      await sendEmail(args);
    },
    baseUrl: appBaseUrl(),
  };
}
