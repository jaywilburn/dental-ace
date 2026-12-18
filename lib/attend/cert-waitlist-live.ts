import "server-only";
import { prisma } from "@/lib/prisma";
import { appBaseUrl } from "@/lib/app-url";
import { sendEmail } from "@/lib/email/send";
import { signupNotificationRecipients } from "@/lib/auth/signup-notification";
import {
  recordBlockedVisit,
  notifyCertWaitlist,
  sweepCertWaitlists,
  type BlockedVisit,
  type WaitlistDeps,
} from "@/lib/attend/cert-waitlist";

/*
  lib/attend/cert-waitlist.ts wired to Prisma, Resend, the pinned base URL and
  the AADB ops list. Callers run these inside after() so a slow send never holds
  up the attendee page, the Stripe webhook or an admin redirect.

  With no RESEND_API_KEY, sendEmail only logs. For the waitlist that would mark
  a student notified who was never emailed, so log mode counts as a failed send
  here (the claim is released and a later run retries).
*/

function liveDeps(): WaitlistDeps {
  return {
    db: prisma,
    baseUrl: appBaseUrl(),
    opsEmails: signupNotificationRecipients(),
    sendEmail: async (msg) => {
      if (!process.env.RESEND_API_KEY) {
        throw new Error("Email is in log mode (no RESEND_API_KEY), so nothing was sent.");
      }
      await sendEmail(msg);
    },
  };
}

export function recordBlockedVisitNow(visit: BlockedVisit) {
  return recordBlockedVisit(visit, liveDeps());
}

/** After a cert balance goes up. Never throws: the caller's grant already committed. */
export async function notifyCertWaitlistNow(companyId: string) {
  try {
    return await notifyCertWaitlist(companyId, liveDeps());
  } catch (err) {
    console.error("[cert-waitlist] notify failed", companyId, err);
    return null;
  }
}

export function sweepCertWaitlistsNow() {
  return sweepCertWaitlists(liveDeps());
}
