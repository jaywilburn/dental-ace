import type { PrismaClient } from "@prisma/client";
import type { ReactElement } from "react";
import CertLinkBlockedEmail from "@/emails/cert-link-blocked";
import CertWaitlistReadyEmail from "@/emails/cert-waitlist-ready";
import {
  blockedAlertKey,
  isWaitlistLinkOpen,
  mergeRecipients,
  waitlistLinkUrl,
  type WaitlistLinkState,
} from "@/lib/attend/cert-waitlist-rules";

/*
  Core of the zero-balance path (rules in cert-waitlist-rules.ts). Every
  dependency is injected so it is unit-tested without Prisma or Resend; the
  wired versions live in cert-waitlist-live.ts.

  - recordBlockedVisit: an attendee page or the provider API (viaApi) hit a
    zero balance. Inserts the notification_log key first, so at most one alert
    per company per UTC day, then emails the account holders + AADB. Never
    throws (it runs in after() on a public page).
  - notifyCertWaitlist: the company has certificates again. Each waiting
    student is CLAIMED (notified_at set where it is still null) before the
    email, so two triggers at once never double-send; a failed send releases
    the claim and records the error, so the next run retries. Students whose
    course or event has since closed stay waiting and are counted as closed.
  - sweepCertWaitlists: the daily cron backstop for any path that raised a
    balance without calling notifyCertWaitlist (the reconcile script, SQL).
*/

export type WaitlistDeps = {
  db: Pick<PrismaClient, "company" | "certWaitlistEntry" | "notificationLog">;
  sendEmail: (msg: { to: string | string[]; subject: string; react: ReactElement }) => Promise<void>;
  baseUrl: string;
  /** AADB ops list (AADB_ADMIN_EMAIL, falling back to info@dentalace.org). */
  opsEmails: string[];
  now?: () => Date;
};

export type BlockedVisit = {
  companyId: string;
  kind: "course" | "event";
  title: string;
  idNumber: string;
  /** Refused through the provider API rather than on our attendee page. */
  viaApi?: boolean;
};

export async function recordBlockedVisit(
  visit: BlockedVisit,
  deps: WaitlistDeps,
): Promise<"alerted" | "throttled" | "failed"> {
  const now = deps.now?.() ?? new Date();
  try {
    const inserted = await deps.db.notificationLog.createMany({
      data: [blockedAlertKey(visit.companyId, now)],
      skipDuplicates: true,
    });
    if (inserted.count !== 1) return "throttled";

    const company = await deps.db.company.findUnique({
      where: { id: visit.companyId },
      select: { name: true, users: { select: { email: true } } },
    });
    if (!company) return "failed";

    const holders = company.users.map((u) => u.email);
    const base = deps.baseUrl.replace(/\/+$/, "");
    const props = {
      companyName: company.name,
      kindLabel: visit.kind === "course" ? ("Course" as const) : ("Event" as const),
      title: visit.title,
      idNumber: visit.idNumber,
      hasAccountHolder: holders.length > 0,
      buyCertsUrl: `${base}/company/buy/certs`,
      adminUrl: `${base}/admin/companies/${visit.companyId}`,
      viaApi: visit.viaApi,
    };
    await deps.sendEmail({
      to: mergeRecipients(holders, deps.opsEmails),
      subject: CertLinkBlockedEmail.subject(props),
      react: CertLinkBlockedEmail(props),
    });
    return "alerted";
  } catch (err) {
    console.error("[cert-waitlist] blocked-visit alert failed", err);
    return "failed";
  }
}

export type NotifyResult = { sent: number; failed: number; closed: number };

/** Most students emailed per company per run; the cron picks up the rest. */
const BATCH = 500;

export async function notifyCertWaitlist(companyId: string, deps: WaitlistDeps): Promise<NotifyResult> {
  const result: NotifyResult = { sent: 0, failed: 0, closed: 0 };
  const now = deps.now?.() ?? new Date();

  const company = await deps.db.company.findUnique({
    where: { id: companyId },
    select: { certBalance: true },
  });
  if (!company || company.certBalance <= 0) return result;

  const entries = await deps.db.certWaitlistEntry.findMany({
    where: { companyId, notifiedAt: null },
    orderBy: { createdAt: "asc" },
    take: BATCH,
    select: {
      id: true,
      attendeeName: true,
      attendeeEmail: true,
      course: {
        select: { attendeeLinkToken: true, expiresAt: true, retiredAt: true, application: { select: { courseTitle: true } } },
      },
      event: { select: { attendeeLinkToken: true, status: true, expiresAt: true, name: true } },
    },
  });

  for (const entry of entries) {
    const target = linkTarget(entry);
    if (!target || !isWaitlistLinkOpen(target.state, now)) {
      result.closed++;
      continue;
    }

    const claimed = await deps.db.certWaitlistEntry.updateMany({
      where: { id: entry.id, notifiedAt: null },
      data: { notifiedAt: now, lastError: null },
    });
    if (claimed.count !== 1) continue;

    const props = {
      attendeeName: entry.attendeeName,
      title: target.title,
      linkUrl: waitlistLinkUrl(deps.baseUrl, target.state.kind, target.token),
    };
    try {
      await deps.sendEmail({
        to: entry.attendeeEmail,
        subject: CertWaitlistReadyEmail.subject(props),
        react: CertWaitlistReadyEmail(props),
      });
      result.sent++;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error("[cert-waitlist] waitlist email failed", entry.id, message);
      await deps.db.certWaitlistEntry.updateMany({
        where: { id: entry.id },
        data: { notifiedAt: null, lastError: message.slice(0, 500) },
      });
      result.failed++;
    }
  }
  return result;
}

export async function sweepCertWaitlists(
  deps: WaitlistDeps,
): Promise<NotifyResult & { companies: number }> {
  const rows = await deps.db.certWaitlistEntry.findMany({
    where: { notifiedAt: null, company: { certBalance: { gt: 0 } } },
    distinct: ["companyId"],
    select: { companyId: true },
  });
  const total = { companies: rows.length, sent: 0, failed: 0, closed: 0 };
  for (const { companyId } of rows) {
    const r = await notifyCertWaitlist(companyId, deps);
    total.sent += r.sent;
    total.failed += r.failed;
    total.closed += r.closed;
  }
  return total;
}

type EntryLinks = {
  course: {
    attendeeLinkToken: string;
    expiresAt: Date;
    retiredAt: Date | null;
    application: { courseTitle: string | null };
  } | null;
  event: { attendeeLinkToken: string; status: string; expiresAt: Date | null; name: string } | null;
};

function linkTarget(entry: EntryLinks): { state: WaitlistLinkState; token: string; title: string } | null {
  if (entry.course) {
    return {
      state: { kind: "course", expiresAt: entry.course.expiresAt, retiredAt: entry.course.retiredAt },
      token: entry.course.attendeeLinkToken,
      title: entry.course.application.courseTitle ?? "your course",
    };
  }
  if (entry.event) {
    return {
      state: { kind: "event", status: entry.event.status, expiresAt: entry.event.expiresAt },
      token: entry.event.attendeeLinkToken,
      title: entry.event.name,
    };
  }
  return null;
}
