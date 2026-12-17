import "server-only";
import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { MAX_ATTEMPTS } from "@/lib/attend/lockout";
import { lockedOutAttendees, type LockedOutAttendee } from "@/lib/admin/attempt-reset-rules";

/*
  Attendees who have used every quiz attempt on a course or event and have not
  been reset (lib/admin/attempt-reset.ts). Shared by /admin/attempts, the
  dashboard inbox and the sidebar badge, so all three always agree.

  The groupBy narrows to (target, email) pairs with enough failures; the rows
  for those pairs then go through lockedOutAttendees, which drops anyone who
  has since passed.
*/
// cache(): the layout badge and the dashboard inbox share one query per request.
export const loadLockedAttendees = cache(async (): Promise<LockedOutAttendee[]> => {
  const candidates = await prisma.issuedCertificate.groupBy({
    by: ["courseId", "eventId", "attendeeEmail"],
    where: { passed: false, attemptResetAt: null },
    having: { id: { _count: { gte: MAX_ATTEMPTS } } },
  });
  if (candidates.length === 0) return [];

  const rows = await prisma.issuedCertificate.findMany({
    where: {
      attemptResetAt: null,
      OR: candidates.map((c) => ({
        ...(c.eventId ? { eventId: c.eventId } : { courseId: c.courseId }),
        attendeeEmail: { equals: c.attendeeEmail, mode: "insensitive" as const },
      })),
    },
    select: { courseId: true, eventId: true, attendeeEmail: true, attendeeName: true, passed: true, issuedAt: true },
  });
  return lockedOutAttendees(rows);
});
