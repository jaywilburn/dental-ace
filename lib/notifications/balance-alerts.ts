import type { PrismaClient } from "@prisma/client";
import type { ReactElement } from "react";
import LowCertBalanceEmail from "@/emails/low-cert-balance";
import CertBalanceExhaustedEmail from "@/emails/cert-balance-exhausted";
import { mergeRecipients } from "@/lib/attend/cert-waitlist-rules";
import { balanceAlertKind, isCooldownElapsed, type BalanceAlert } from "@/lib/notifications/lifecycle";

/*
  Certificate balance emails to a provider (rules in lifecycle.ts). Every
  dependency is injected so this is unit-tested without Prisma or Resend; the
  wired versions live in balance-alerts-live.ts.

  Two triggers, one sender:
  - sendBalanceCrossing: a certificate issue just landed the balance on the
    alert threshold or on zero (balanceCrossing). Sent straight away, with no
    cooldown, because each run-down crosses each line once. Until 2026-12 the
    daily cron was the only trigger, so a busy provider could go from "fine" to
    zero between two runs: Pearl, Inc. got its first low-balance email at
    11:00 UTC on 2026-12-18 and was turning students away by 12:02.
  - sendBalanceReminder: the daily cron. Repeats every BALANCE_REMINDER_DAYS
    while the balance stays low or at zero, and catches any drop the crossing
    cannot see (an admin removing certificates, a failed crossing send).

  Both write notification_log BEFORE sending, so a failed send is not retried
  until the reminder cooldown passes. That at-most-once tradeoff is deliberate
  (never a duplicate) and matches the other lifecycle emails.

  Recipients: the provider's account holders, always. The AADB ops list is
  copied on ONE email only, the crossing to zero, so AADB hears once that a
  provider just ran out (and is the only reader when the provider has no
  account holder). The weekly reminders never copy AADB: with dozens of dormant
  legacy companies at zero, a copy of every repeat would bury the alerts that
  matter. AADB still gets the blocked-student alert (lib/attend/cert-waitlist.ts)
  and sees every zero-balance company on the admin dashboard.
*/

export const LOW_BALANCE_KIND = "low_balance";
export const BALANCE_EXHAUSTED_KIND = "balance_exhausted";
export const BALANCE_REMINDER_DAYS = 7;

export type BalanceAlertDeps = {
  db: Pick<PrismaClient, "company" | "notificationLog">;
  sendEmail: (msg: { to: string | string[]; subject: string; react: ReactElement }) => Promise<void>;
  baseUrl: string;
  /** AADB ops list (AADB_ADMIN_EMAIL, falling back to info@dentalace.org). */
  opsEmails: string[];
  now?: () => Date;
};

export type BalanceAlertCompany = {
  id: string;
  name: string;
  certBalance: number;
  certAlertThreshold: number;
  users: { email: string }[];
};

export type BalanceAlertOutcome = "sent" | "not_due" | "cooldown" | "duplicate" | "no_recipient" | "failed";

function logKind(kind: BalanceAlert): string {
  return kind === "exhausted" ? BALANCE_EXHAUSTED_KIND : LOW_BALANCE_KIND;
}

type Trigger = "crossing" | "reminder";

function recipientsFor(
  kind: BalanceAlert,
  trigger: Trigger,
  company: BalanceAlertCompany,
  deps: BalanceAlertDeps,
): string[] {
  const holders = company.users.map((u) => u.email);
  const copyAadb = kind === "exhausted" && trigger === "crossing";
  return mergeRecipients(holders, copyAadb ? deps.opsEmails : []);
}

/** Claim the notification_log key, then send. `periodKey` decides what counts as a repeat. */
async function claimAndSend(
  kind: BalanceAlert,
  trigger: Trigger,
  company: BalanceAlertCompany,
  periodKey: string,
  deps: BalanceAlertDeps,
): Promise<BalanceAlertOutcome> {
  const to = recipientsFor(kind, trigger, company, deps);
  if (to.length === 0) return "no_recipient";

  const inserted = await deps.db.notificationLog.createMany({
    data: [{ companyId: company.id, kind: logKind(kind), refId: company.id, periodKey }],
    skipDuplicates: true,
  });
  if (inserted.count !== 1) return "duplicate";

  const base = deps.baseUrl.replace(/\/+$/, "");
  const buyCertsUrl = `${base}/company/buy/certs`;
  if (kind === "exhausted") {
    const props = {
      companyName: company.name,
      buyCertsUrl,
      hasAccountHolder: company.users.length > 0,
      adminUrl: `${base}/admin/companies/${company.id}`,
    };
    await deps.sendEmail({
      to,
      subject: CertBalanceExhaustedEmail.subject(props),
      react: CertBalanceExhaustedEmail(props),
    });
  } else {
    const props = {
      companyName: company.name,
      certBalance: company.certBalance,
      threshold: company.certAlertThreshold,
      buyCertsUrl,
    };
    await deps.sendEmail({ to, subject: LowCertBalanceEmail.subject(props), react: LowCertBalanceEmail(props) });
  }
  return "sent";
}

/**
 * After a certificate issue reported a crossing. Re-reads the company, because
 * this runs after the response: a provider who topped up in the meantime gets
 * nothing, and a "low" that has already run on to zero is left to the zero
 * alert its own issue triggers. Never throws: the certificate is already issued.
 */
export async function sendBalanceCrossing(
  companyId: string,
  kind: BalanceAlert,
  deps: BalanceAlertDeps,
): Promise<BalanceAlertOutcome> {
  const now = deps.now?.() ?? new Date();
  try {
    const company = await deps.db.company.findUnique({
      where: { id: companyId },
      select: {
        id: true,
        name: true,
        certBalance: true,
        certAlertThreshold: true,
        users: { select: { email: true } },
      },
    });
    if (!company) return "not_due";
    if (balanceAlertKind(company.certBalance, company.certAlertThreshold) !== kind) return "not_due";
    // Timestamped: a top-up and a second run-down on the same UTC day is a new
    // crossing, not a duplicate of the first.
    return await claimAndSend(kind, "crossing", company, now.toISOString(), deps);
  } catch (err) {
    console.error("[balance-alerts] crossing alert failed", companyId, kind, err);
    return "failed";
  }
}

/**
 * The daily cron's pass over one company. Sends when the balance is low or at
 * zero and the last email of that kind (crossing or reminder) is at least
 * BALANCE_REMINDER_DAYS old. Goes to the provider's account holders only, so
 * a provider with none gets no reminder. Never throws, so one provider's
 * failed send cannot stop the run for the rest.
 */
export async function sendBalanceReminder(
  company: BalanceAlertCompany,
  deps: BalanceAlertDeps,
): Promise<{ kind: BalanceAlert | null; outcome: BalanceAlertOutcome }> {
  const kind = balanceAlertKind(company.certBalance, company.certAlertThreshold);
  if (!kind) return { kind, outcome: "not_due" };
  const now = deps.now?.() ?? new Date();
  try {
    const last = await deps.db.notificationLog.findFirst({
      where: { companyId: company.id, kind: logKind(kind) },
      orderBy: { sentAt: "desc" },
      select: { sentAt: true },
    });
    if (!isCooldownElapsed(last?.sentAt ?? null, now, BALANCE_REMINDER_DAYS)) {
      return { kind, outcome: "cooldown" };
    }
    // Dated: two cron runs on the same UTC day claim the same key, so only one sends.
    return { kind, outcome: await claimAndSend(kind, "reminder", company, now.toISOString().slice(0, 10), deps) };
  } catch (err) {
    console.error("[balance-alerts] reminder failed", company.id, kind, err);
    return { kind, outcome: "failed" };
  }
}
