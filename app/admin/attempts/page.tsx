import Link from "next/link";
import { ConsolePageHeader as PageHeader } from "@/components/console/console-shell";
import { requireStaff } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { MAX_ATTEMPTS } from "@/lib/attend/lockout";
import { loadLockedAttendees } from "@/lib/admin/locked-attendees";
import { resetAttendeeAttempts } from "@/lib/admin/attempt-reset";
import { RESET_REASON_MAX } from "@/lib/admin/attempt-reset-rules";
import { Button, FormActions } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";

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

  const locked = await loadLockedAttendees();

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
    <div className="page-wide">
      <PageHeader
        title="Locked-out Attendees"
        subtitle={`Attendees who failed a course or event quiz ${MAX_ATTEMPTS} times and can no longer claim a certificate`}
      />
      {ok === "reset" ? (
        <p className="banner banner-ok" role="status">
          Attempts reset. The attendee can use the same attendee link again and gets {MAX_ATTEMPTS} fresh attempts.
        </p>
      ) : null}
      {error ? (
        <p className="banner banner-error" role="alert">
          {error}
        </p>
      ) : null}
      <section className="panel" aria-label="Locked-out attendees" style={{ padding: 0, overflow: "hidden" }}>
        {locked.length === 0 ? (
          <p className="empty-state" style={{ padding: 24 }}>
            <strong>No locked-out attendees.</strong> Anyone who fails a quiz {MAX_ATTEMPTS} times will show here,
            and you can give them fresh attempts from this page.
          </p>
        ) : (
          <div className="table-scroll">
            <table className="data-table wide">
              <thead>
                <tr>
                  <th>Attendee</th>
                  <th>Course or event</th>
                  <th>Company</th>
                  <th className="num">Failed</th>
                  <th className="num">Last attempt</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {locked.map((l) => {
                  const t = targets.get(l.targetId);
                  const key = `${l.scope}:${l.targetId}:${l.attendeeEmail}`;
                  return (
                    <tr key={key}>
                      <td>
                        <span className="cell-course">{l.attendeeName}</span>
                        <span className="cell-sub">
                          {l.attendeeEmail}
                        </span>
                      </td>
                      <td>
                        <span className="cell-course">{t?.title ?? "Unknown"}</span>
                        <span className="cell-id">
                          {l.scope === "event" ? "Event" : "Course"}
                          {t?.idNumber ? ` · ${t.idNumber}` : ""}
                        </span>
                      </td>
                      <td>
                        {t ? (
                          <Link href={`/admin/companies/${t.company.id}`} className="text-link">
                            {t.company.name}
                          </Link>
                        ) : (
                          <span className="field-hint">Unknown</span>
                        )}
                      </td>
                      <td className="num">{l.failedCount}</td>
                      <td className="num" style={{ whiteSpace: "nowrap" }}>
                        {formatDate(l.lastAttemptAt)}
                      </td>
                      <td>
                        <details className="group">
                          <summary className="btn">
                            <span className="group-open:hidden">Reset attempts</span>
                            <span className="hidden group-open:inline">Cancel</span>
                          </summary>
                          <form action={resetAttendeeAttempts} className="inset" style={{ width: 264 }}>
                            <input type="hidden" name="scope" value={l.scope} />
                            <input type="hidden" name="targetId" value={l.targetId} />
                            <input type="hidden" name="attendeeEmail" value={l.attendeeEmail} />
                            <FieldGroup>
                              <FieldDescription>
                                {l.attendeeName} gets {MAX_ATTEMPTS} fresh attempts on the same attendee link. Their
                                failed attempts are kept and recorded in the Audit Log.
                              </FieldDescription>
                              <Field>
                                <FieldLabel htmlFor={`reset-${key}-reason`} required>
                                  Reason
                                </FieldLabel>
                                <Textarea
                                  id={`reset-${key}-reason`}
                                  name="reason"
                                  required
                                  maxLength={RESET_REASON_MAX}
                                  rows={2}
                                  placeholder="e.g. Host asked for another try"
                                />
                              </Field>
                              <FormActions divider={false}>
                                <Button type="submit" size="sm">
                                  Reset attempts
                                </Button>
                              </FormActions>
                            </FieldGroup>
                          </form>
                        </details>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
