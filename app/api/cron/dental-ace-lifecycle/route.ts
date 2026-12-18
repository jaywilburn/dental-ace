import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { appBaseUrl } from "@/lib/app-url";
import { sendEmail } from "@/lib/email/send";
import CourseExpiringEmail from "@/emails/course-expiring";
import { sweepCertWaitlistsNow } from "@/lib/attend/cert-waitlist-live";
import { sendBalanceReminderNow } from "@/lib/notifications/balance-alerts-live";
import { daysUntil, dueCourseReminders } from "@/lib/notifications/lifecycle";

/*
  Daily Dental ACE lifecycle cron (Vercel Cron -> vercel.json). One pass:
   - course-expiry reminders at 60 and 30 days (send-once per course+threshold)
   - cert-balance reminders: exhausted (==0) or low (<=threshold), mutually
     exclusive, every 7 days while it lasts (lib/notifications/balance-alerts.ts).
     The FIRST email of each run-down is not sent here: the attendee submit
     paths send it the moment a certificate issue crosses the line. This pass
     repeats it, and catches a drop that path cannot see.
   - certificate waitlist backstop: emails students waiting on a company whose
     balance went back above 0 by a path that does not notify (the reconcile
     script, SQL). Webhook and admin grants notify straight away.

  Auth: Vercel Cron sends `Authorization: Bearer <CRON_SECRET>`. Reject any
  mismatch; with no secret set, allow only outside production (dev convenience).
  Dedupe is enforced by inserting into notification_log first and only emailing
  when the insert is new.
*/

export const runtime = "nodejs";

function authorized(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  const provided = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (secret) return provided === secret;
  return process.env.NODE_ENV !== "production";
}

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function fmtDate(d: Date): string {
  return d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
}

// The notification_log row is inserted BEFORE sending the email, so a transient
// sendEmail failure suppresses that notification permanently. This is an
// intentional at-most-once / never-duplicate tradeoff, matching
// app/api/cron/protrack-reminders (and the balance reminders, which wait out
// their cooldown instead). Do not reorder without that tradeoff in mind.

/** Send-once: insert the key; email only when the row is newly created. */
async function sendOnce(
  key: { companyId: string; kind: string; refId: string; periodKey: string },
  send: () => Promise<void>,
): Promise<boolean> {
  const inserted = await prisma.notificationLog.createMany({ data: [key], skipDuplicates: true });
  if (inserted.count !== 1) return false;
  await send();
  return true;
}

export async function GET(request: NextRequest) {
  if (!authorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const origin = appBaseUrl();
  const now = new Date();
  let coursesReminded = 0;
  let lowBalance = 0;
  let exhausted = 0;
  let balanceFailed = 0;

  // 1) Course-expiry reminders. Retired courses (lib/admin/course-retire.ts)
  // are not the company's offerings, so they never prompt a renewal.
  const courses = await prisma.accreditedCourse.findMany({
    where: { expiresAt: { gt: now }, retiredAt: null },
    select: {
      id: true,
      companyId: true,
      courseIdNumber: true,
      expiresAt: true,
      application: { select: { courseTitle: true } },
      company: { select: { name: true, users: { select: { email: true } } } },
    },
  });

  for (const course of courses) {
    const recipients = course.company.users.map((u) => u.email);
    if (recipients.length === 0) continue;
    const days = daysUntil(course.expiresAt, now);
    for (const t of dueCourseReminders(days)) {
      const kind = t === "d60" ? "course_expiring_60" : "course_expiring_30";
      const daysRemaining = t === "d60" ? 60 : 30;
      const props = {
        companyName: course.company.name,
        courseTitle: course.application.courseTitle ?? "your course",
        courseIdNumber: course.courseIdNumber,
        expiresAt: fmtDate(course.expiresAt),
        daysRemaining,
        myCoursesUrl: `${origin}/company/courses`,
      };
      const sent = await sendOnce(
        { companyId: course.companyId, kind, refId: course.id, periodKey: isoDate(course.expiresAt) },
        () => sendEmail({ to: recipients, subject: CourseExpiringEmail.subject(props), react: CourseExpiringEmail(props) }),
      );
      if (sent) coursesReminded++;
    }
  }

  // 2) Per-company: balance reminders. sendBalanceReminderNow never throws,
  // so one provider's failed send cannot stop the run for the rest.
  const companies = await prisma.company.findMany({
    select: {
      id: true,
      name: true,
      certBalance: true,
      certAlertThreshold: true,
      users: { select: { email: true } },
    },
  });

  for (const c of companies) {
    const { kind, outcome } = await sendBalanceReminderNow(c);
    if (outcome === "failed") balanceFailed++;
    else if (outcome === "sent" && kind === "exhausted") exhausted++;
    else if (outcome === "sent" && kind === "low") lowBalance++;
  }

  // 3) Certificate waitlist backstop (lib/attend/cert-waitlist.ts). A failure
  // here must not hide the counts above, so it is reported, not thrown.
  let waitlist: Awaited<ReturnType<typeof sweepCertWaitlistsNow>> | { error: string };
  try {
    waitlist = await sweepCertWaitlistsNow();
  } catch (err) {
    console.error("[dental-ace-lifecycle] waitlist sweep failed", err);
    waitlist = { error: err instanceof Error ? err.message : String(err) };
  }

  return NextResponse.json({ ok: true, coursesReminded, lowBalance, exhausted, balanceFailed, waitlist });
}
