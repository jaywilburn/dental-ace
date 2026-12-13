"use server";

import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { rateLimitKeyFromHeaders } from "@/lib/verify/rate-limit";
import { redactEmails } from "@/lib/attend/email-typo";
import { isWaitlistLinkOpen, parseWaitlistForm } from "@/lib/attend/cert-waitlist-rules";

/*
  Public "email me when certificates are available" form, shown on a course or
  event attendee link whose provider has a zero cert_balance. Re-checks the link
  server-side: a closed link refuses, and a balance that came back in the
  meantime tells the student to reload instead of queueing them. Joining again
  (same link, same email) clears notified_at, so a student turned away a second
  time is emailed again. The notifier is lib/attend/cert-waitlist.ts.

  Anyone can submit this, and every entry later becomes an email from our
  domain, so: the rate limit keys on the platform-set client IP (never the
  spoofable first X-Forwarded-For hop), a company holds at most
  WAITLIST_CAP_PER_COMPANY unsent entries, and the name cannot carry a link
  (cert-waitlist-rules.ts).
*/

export type JoinWaitlistResult =
  | { status: "joined" }
  | { status: "available" }
  | { status: "closed" }
  | { status: "full" }
  | { status: "rate_limited" }
  | { status: "invalid"; fieldErrors: Record<string, string[]> };

/** Unsent waitlist entries a company may hold; past this the form refuses. */
const WAITLIST_CAP_PER_COMPANY = 200;

async function companyWaitlistFull(companyId: string): Promise<boolean> {
  const pending = await prisma.certWaitlistEntry.count({ where: { companyId, notifiedAt: null } });
  return pending >= WAITLIST_CAP_PER_COMPANY;
}

export async function joinCertWaitlist(input: unknown): Promise<JoinWaitlistResult> {
  const parsed = parseWaitlistForm(input);
  if (!parsed.ok) {
    console.error("[joinCertWaitlist] invalid submission", redactEmails(JSON.stringify(parsed.fieldErrors)));
    return { status: "invalid", fieldErrors: parsed.fieldErrors };
  }
  const form = parsed.data;

  const h = await headers();
  const ip = rateLimitKeyFromHeaders(h as unknown as Headers);
  if (!rateLimit(`waitlist:${ip}:${form.token}`, { limit: 5, windowMs: 10 * 60 * 1000 }).ok) {
    return { status: "rate_limited" };
  }

  const person = { attendeeName: form.attendeeName, attendeeEmail: form.attendeeEmail };
  const rejoin = { attendeeName: form.attendeeName, notifiedAt: null, lastError: null };

  if (form.kind === "course") {
    const course = await prisma.accreditedCourse.findUnique({
      where: { attendeeLinkToken: form.token },
      select: { id: true, companyId: true, expiresAt: true, retiredAt: true, company: { select: { certBalance: true } } },
    });
    if (!course || !isWaitlistLinkOpen({ kind: "course", expiresAt: course.expiresAt, retiredAt: course.retiredAt })) {
      return { status: "closed" };
    }
    if (course.company.certBalance > 0) return { status: "available" };
    if (await companyWaitlistFull(course.companyId)) return { status: "full" };
    await prisma.certWaitlistEntry.upsert({
      where: { courseId_attendeeEmail: { courseId: course.id, attendeeEmail: form.attendeeEmail } },
      create: { companyId: course.companyId, courseId: course.id, ...person },
      update: rejoin,
    });
    return { status: "joined" };
  }

  const event = await prisma.event.findUnique({
    where: { attendeeLinkToken: form.token },
    select: { id: true, companyId: true, status: true, expiresAt: true, company: { select: { certBalance: true } } },
  });
  if (!event || !isWaitlistLinkOpen({ kind: "event", status: event.status, expiresAt: event.expiresAt })) {
    return { status: "closed" };
  }
  if (event.company.certBalance > 0) return { status: "available" };
  if (await companyWaitlistFull(event.companyId)) return { status: "full" };
  await prisma.certWaitlistEntry.upsert({
    where: { eventId_attendeeEmail: { eventId: event.id, attendeeEmail: form.attendeeEmail } },
    create: { companyId: event.companyId, eventId: event.id, ...person },
    update: rejoin,
  });
  return { status: "joined" };
}
