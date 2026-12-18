import "server-only";
import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { appBaseUrl } from "@/lib/app-url";
import { sendEmail } from "@/lib/email/send";
import { signupNotificationRecipients } from "@/lib/auth/signup-notification";
import type { BalanceAlert } from "@/lib/notifications/lifecycle";
import {
  sendBalanceCrossing,
  sendBalanceReminder,
  type BalanceAlertCompany,
  type BalanceAlertDeps,
} from "@/lib/notifications/balance-alerts";

/*
  lib/notifications/balance-alerts.ts wired to Prisma, Resend, the pinned base
  URL and the AADB ops list (AADB_ADMIN_EMAIL, falling back to
  info@dentalace.org, so the one email AADB is copied on, the crossing to
  zero, reaches them even when the env var is unset).

  With no RESEND_API_KEY, sendEmail only logs. The core claims its
  notification_log row before sending, so a log-mode run would record an email
  nobody received and silence the real one for a week. Log mode therefore sends
  and claims nothing here.
*/

function liveDeps(): BalanceAlertDeps {
  return {
    db: prisma,
    baseUrl: appBaseUrl(),
    opsEmails: signupNotificationRecipients(),
    sendEmail,
  };
}

function emailIsLive(): boolean {
  return Boolean(process.env.RESEND_API_KEY);
}

/**
 * Call right after the issue transaction commits, with the crossing it
 * reported. after(): the attendee's result never waits on, or fails with, the
 * provider's email.
 */
export function queueBalanceCrossingAlert(companyId: string, kind: BalanceAlert): void {
  if (!emailIsLive()) {
    console.log(`[balance-alerts] log mode, crossing not sent: ${kind} for company ${companyId}`);
    return;
  }
  after(() => sendBalanceCrossing(companyId, kind, liveDeps()));
}

/** The daily cron's pass over one company (dental-ace-lifecycle). */
export async function sendBalanceReminderNow(company: BalanceAlertCompany) {
  if (!emailIsLive()) return { kind: null, outcome: "not_due" as const };
  return sendBalanceReminder(company, liveDeps());
}
