import Link from "next/link";
import { ConsolePageHeader as PageHeader } from "@/components/console/console-shell";
import { requireStaff } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";

/*
  Rejection history for the REVIEWER role, for BOTH applications and events,
  with the reviewer notes that were emailed to the provider.

  Events were missing here until 2026-07-29. They appear in exactly one list,
  the pending queue, so the moment one was decided it fell out of that query and
  showed up nowhere else. A rejected SELECTIVE_INLINE event was doubly invisible
  because it creates no CourseApplication rows either, leaving the emailed deep
  link as the only way back to it.
*/
export default async function ReviewerRejectedPage() {
  await requireStaff("REVIEWER");
  const [apps, events] = await Promise.all([
    prisma.courseApplication.findMany({
      where: { status: "REJECTED" },
      include: {
        company: { select: { name: true } },
        reviewedBy: { select: { email: true } },
      },
      orderBy: { reviewedAt: "desc" },
      take: 100,
    }),
    // Events carry reviewedBy directly; there is no application to read it from.
    prisma.event.findMany({
      where: { status: "REJECTED" },
      include: {
        company: { select: { name: true } },
        reviewedBy: { select: { email: true } },
        _count: { select: { sessions: true } },
      },
      orderBy: { reviewedAt: "desc" },
      take: 100,
    }),
  ]);

  const fmtDay = (d: Date | null) =>
    d?.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) ?? "Not recorded";

  return (
    <div className="page-wide">
      <PageHeader
        title="Rejected"
        subtitle={`${apps.length} application${apps.length === 1 ? "" : "s"} and ${events.length} event${events.length === 1 ? "" : "s"} on record`}
      />

      <section className="panel">
        <div className="panel-heading-row">
          <div className="panel-heading-wrap">
            <h2 className="panel-heading">Rejected applications</h2>
            <span className="section-count">{apps.length}</span>
          </div>
          <span className="panel-note">The reason was emailed to the provider</span>
        </div>
        {apps.length === 0 ? (
          <p className="empty-state">No rejections on record.</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table wide">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Company</th>
                  <th>Course</th>
                  <th>Reason</th>
                  <th>Reviewer</th>
                  <th className="action-col">
                    <span className="sr-only">Open</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {apps.map((app) => (
                  <tr key={app.id}>
                    <td style={{ whiteSpace: "nowrap" }}>{fmtDay(app.reviewedAt)}</td>
                    <td>{app.company.name}</td>
                    <td className="cell-strong">{app.courseTitle ?? "Untitled course"}</td>
                    <td className="reason-cell">{app.reviewerNotes ?? <span className="panel-note">No reason recorded</span>}</td>
                    <td>{app.reviewedBy?.email ?? <span className="panel-note">Not recorded</span>}</td>
                    <td className="action-col">
                      <Link href={`/reviewer/${app.id}`} className="open-btn">
                        Open
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel">
        <div className="panel-heading-row">
          <div className="panel-heading-wrap">
            <h2 className="panel-heading">Rejected events</h2>
            <span className="section-count">{events.length}</span>
          </div>
        </div>
        {events.length === 0 ? (
          <p className="empty-state">No rejected events on record.</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table wide">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Company</th>
                  <th>Event</th>
                  <th>Reason</th>
                  <th>Reviewer</th>
                  <th className="action-col">
                    <span className="sr-only">Open</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {events.map((ev) => (
                  <tr key={ev.id}>
                    <td style={{ whiteSpace: "nowrap" }}>{fmtDay(ev.reviewedAt)}</td>
                    <td>{ev.company.name}</td>
                    <td>
                      <span className="cell-course">{ev.name || "Untitled event"}</span>
                      <span className="cell-id">
                        {ev._count.sessions} session{ev._count.sessions === 1 ? "" : "s"}
                      </span>
                    </td>
                    <td className="reason-cell">{ev.reviewerNotes ?? <span className="panel-note">No reason recorded</span>}</td>
                    <td>{ev.reviewedBy?.email ?? <span className="panel-note">Not recorded</span>}</td>
                    <td className="action-col">
                      <Link href={`/reviewer/events/${ev.id}`} className="open-btn">
                        Open
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
