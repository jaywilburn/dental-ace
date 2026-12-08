import Link from "next/link";
import { PageHeader } from "@/components/portal-shell";
import { requireStaff } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { MAX_ATTEMPTS } from "@/lib/attend/lockout";
import { resetAttendeeAttempts } from "@/lib/admin/attempt-reset";
import { RESET_REASON_MAX, lockedOutAttendees } from "@/lib/admin/attempt-reset-rules";

/*
  Locked-out attendees: everyone the attendee form currently refuses with "No
  attempts remaining" (no pass, MAX_ATTEMPTS failed attempts not yet reset), on
  any course or event, with an admin-only Reset control (lib/admin/attempt-reset.ts).

  Loading is bounded by the lockouts, not the certificate table: one groupBy
  finds (course or event, email) pairs with enough un-reset failures, then only
  those pairs' rows are loaded so lockedOutAttendees can drop anyone who has
  since passed. Attendee actions store email lowercased, so grouping on the
  stored value groups by identity.
*/

function formatDate(d: Date): string {
  return d.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
}

export default async function AdminAttemptsPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  await requireStaff("ADMIN");
  const { ok, error } = await searchParams;

  const candidates = await prisma.issuedCertificate.groupBy({
    by: ["courseId", "eventId", "attendeeEmail"],
    where: { passed: false, attemptResetAt: null },
    having: { id: { _count: { gte: MAX_ATTEMPTS } } },
  });

  const rows = candidates.length
    ? await prisma.issuedCertificate.findMany({
        where: {
          attemptResetAt: null,
          OR: candidates.map((c) => ({
            ...(c.eventId ? { eventId: c.eventId } : { courseId: c.courseId }),
            attendeeEmail: { equals: c.attendeeEmail, mode: "insensitive" as const },
          })),
        },
        select: { courseId: true, eventId: true, attendeeEmail: true, attendeeName: true, passed: true, issuedAt: true },
      })
    : [];
  const locked = lockedOutAttendees(rows);

  const courseIds = [...new Set(locked.filter((l) => l.scope === "course").map((l) => l.targetId))];
  const eventIds = [...new Set(locked.filter((l) => l.scope === "event").map((l) => l.targetId))];
  const [courses, events] = await Promise.all([
    courseIds.length
      ? prisma.accreditedCourse.findMany({
          where: { id: { in: courseIds } },
          select: {
            id: true,
            courseIdNumber: true,
            application: { select: { courseTitle: true } },
            company: { select: { id: true, name: true } },
          },
        })
      : [],
    eventIds.length
      ? prisma.event.findMany({
          where: { id: { in: eventIds } },
          select: { id: true, name: true, eventIdNumber: true, company: { select: { id: true, name: true } } },
        })
      : [],
  ]);
  const targets = new Map<string, { title: string; idNumber: string | null; company: { id: string; name: string } }>();
  for (const c of courses) {
    targets.set(c.id, {
      title: c.application.courseTitle ?? "Untitled course",
      idNumber: c.courseIdNumber,
      company: c.company,
    });
  }
  for (const e of events) targets.set(e.id, { title: e.name, idNumber: e.eventIdNumber, company: e.company });

  return (
    <>
      <PageHeader
        title="Locked-out Attendees"
        subtitle={`Attendees who failed a course or event quiz ${MAX_ATTEMPTS} times and can no longer claim a certificate`}
      />
      {ok === "reset" ? (
        <div className="mb-4 rounded-md border border-emerald-400 bg-emerald-50 px-4 py-2.5 text-[13px] text-emerald-700">
          Attempts reset. The attendee can use the same attendee link again and gets {MAX_ATTEMPTS} fresh attempts.
        </div>
      ) : null}
      {error ? (
        <div className="mb-4 rounded-md border border-red-400 bg-red-50 px-4 py-2.5 text-[13px] text-red-700">
          {error}
        </div>
      ) : null}
      <div className="overflow-x-auto rounded-lg border border-border bg-white">
        {locked.length === 0 ? (
          <p className="px-4 py-10 text-center text-[12px] text-text-muted">
            No locked-out attendees. Anyone who fails a quiz {MAX_ATTEMPTS} times will show here.
          </p>
        ) : (
          <table className="w-full min-w-[760px] text-[12px]">
            <thead>
              <tr className="border-b border-border bg-surface text-left text-[10px] uppercase tracking-wide text-text-muted">
                <th className="px-4 py-2 font-semibold">Attendee</th>
                <th className="px-4 py-2 font-semibold">Course or event</th>
                <th className="px-4 py-2 font-semibold">Company</th>
                <th className="px-4 py-2 font-semibold">Failed</th>
                <th className="px-4 py-2 font-semibold">Last attempt</th>
                <th className="px-4 py-2 font-semibold">Action</th>
              </tr>
            </thead>
            <tbody>
              {locked.map((l) => {
                const t = targets.get(l.targetId);
                const key = `${l.scope}:${l.targetId}:${l.attendeeEmail}`;
                return (
                  <tr key={key} className="border-b border-border align-top last:border-b-0">
                    <td className="px-4 py-2 text-navy">
                      <span className="font-medium">{l.attendeeName}</span>
                      <span className="block break-all text-[11px] text-text-muted">{l.attendeeEmail}</span>
                    </td>
                    <td className="px-4 py-2 text-text-mid">
                      <span className="block">{t?.title ?? "Unknown"}</span>
                      <span className="block text-[11px] text-text-muted">
                        {l.scope === "event" ? "Event" : "Course"}
                        {t?.idNumber ? ` · ${t.idNumber}` : ""}
                      </span>
                    </td>
                    <td className="px-4 py-2 text-text-mid">
                      {t ? (
                        <Link href={`/admin/companies/${t.company.id}`} className="text-ace-dark underline">
                          {t.company.name}
                        </Link>
                      ) : (
                        "·"
                      )}
                    </td>
                    <td className="px-4 py-2 text-text-mid tabular-nums">{l.failedCount}</td>
                    <td className="whitespace-nowrap px-4 py-2 text-text-muted tabular-nums">
                      {formatDate(l.lastAttemptAt)}
                    </td>
                    <td className="px-4 py-2">
                      <details className="group">
                        <summary className="inline-flex min-h-9 cursor-pointer list-none items-center rounded-md border border-border bg-white px-3 text-[12px] font-semibold text-navy hover:bg-surface sm:min-h-8 [&::-webkit-details-marker]:hidden">
                          <span className="group-open:hidden">Reset attempts</span>
                          <span className="hidden group-open:inline">Cancel</span>
                        </summary>
                        <form action={resetAttendeeAttempts} className="mt-3 w-64 space-y-3 rounded-md border border-border bg-surface p-3">
                          <input type="hidden" name="scope" value={l.scope} />
                          <input type="hidden" name="targetId" value={l.targetId} />
                          <input type="hidden" name="attendeeEmail" value={l.attendeeEmail} />
                          <p className="text-pretty text-[11px] text-text-mid">
                            {l.attendeeName} gets {MAX_ATTEMPTS} fresh attempts on the same attendee link. Their
                            failed attempts are kept and recorded in the Audit Log.
                          </p>
                          <label className="block text-[12px] font-semibold text-navy">
                            Reason
                            <textarea
                              name="reason"
                              required
                              maxLength={RESET_REASON_MAX}
                              rows={2}
                              placeholder="e.g. Host asked for another try"
                              className="mt-1 w-full rounded-md border border-border bg-white px-3 py-2 text-[13px] font-normal"
                            />
                          </label>
                          <button
                            type="submit"
                            className="rounded-md bg-navy px-3 py-1.5 text-[12px] font-semibold text-white hover:opacity-90"
                          >
                            Reset attempts
                          </button>
                        </form>
                      </details>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
