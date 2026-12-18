import Link from "next/link";
import { ConsolePageHeader as PageHeader } from "@/components/console/console-shell";
import { requireStaff } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { hasCertificateQuiz, quizEditorPath } from "@/lib/admin/course-quiz-status";

/*
  Approved courses history for the REVIEWER role. Lists every accredited
  course with cert-issued count, quiz status, and review attribution. A
  STANDALONE course whose quiz_questions does not hold exactly 5 valid questions
  (all legacy-migrated courses started this way) has an unavailable attendee
  link; admins get a link to the post-approval quiz editor to fix it.

  Event courses that carry a SINGLE MC question (FULL_EVENT_QUIZ, eventId set,
  quiz is not a full 5-question set) are attended via the event link and their
  question is authored through the event, so they show as "Event session"
  (linking to the event) and are never routed to the standalone quiz editor.
  Event courses that DO hold a full 5-question quiz (legacy full-course events,
  incl. pre-July-2026 SELECTIVE_INLINE) keep the standard editable "5 questions"
  status, so the discriminator is quiz shape, not eventId alone.
*/

export default async function ReviewerApprovedPage() {
  const user = await requireStaff("REVIEWER");
  const isAdmin = user.staffRole === "ADMIN";
  // No row cap: this is the only staff-wide course list, and a silent cap
  // hid the oldest (all-legacy) courses once the catalog passed 100 rows.
  // Lightweight SELECTIVE_INLINE events mint NO AccreditedCourse rows, and
  // per-course events mint none either, so approving one made it vanish from
  // every staff list. Query events directly (they carry reviewedBy themselves).
  const approvedEvents = await prisma.event.findMany({
    where: { status: "APPROVED" },
    include: {
      company: { select: { name: true } },
      reviewedBy: { select: { email: true } },
      _count: { select: { sessions: true } },
    },
    orderBy: { approvedAt: "desc" },
  });

  const courses = await prisma.accreditedCourse.findMany({
    include: {
      company: { select: { name: true } },
      application: { select: { courseTitle: true, reviewedBy: { select: { email: true } } } },
    },
    orderBy: { approvedAt: "desc" },
  });

  const fmtMonth = (d: Date) => d.toLocaleDateString("en-US", { month: "short", year: "numeric" });

  return (
    <div className="page-wide">
      <PageHeader
        title="Approved"
        subtitle={`${courses.length} accredited course${courses.length === 1 ? "" : "s"} and ${approvedEvents.length} event${approvedEvents.length === 1 ? "" : "s"} in the system`}
      />

      <section className="panel">
        <div className="panel-heading-row">
          <div className="panel-heading-wrap">
            <h2 className="panel-heading">Approved courses</h2>
            <span className="section-count">{courses.length}</span>
          </div>
          <span className="panel-note">Newest first</span>
        </div>
        {courses.length === 0 ? (
          <p className="empty-state">No approved courses yet.</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table wide">
              <thead>
                <tr>
                  <th>Course</th>
                  <th>Company</th>
                  <th>Approved</th>
                  <th>Expires</th>
                  <th className="num">Certificates issued</th>
                  <th>Quiz</th>
                  <th>Reviewed by</th>
                </tr>
              </thead>
              <tbody>
                {courses.map((c) => {
                  const hasQuiz = hasCertificateQuiz(c.quizQuestions);
                  return (
                    <tr key={c.id}>
                      <td>
                        <span className="cell-course">{c.application.courseTitle ?? "Untitled course"}</span>
                        <span className="cell-id">{c.courseIdNumber}</span>
                        {/* Retired courses stay listed for staff (nothing is deleted)
                            but are labelled; see lib/admin/course-retire.ts. */}
                        {c.retiredAt ? (
                          <span className="tag" style={{ marginLeft: 8 }}>
                            Retired{" "}
                            {c.retiredAt.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                          </span>
                        ) : null}
                      </td>
                      <td>{c.company.name}</td>
                      <td style={{ whiteSpace: "nowrap" }}>{fmtMonth(c.approvedAt)}</td>
                      <td style={{ whiteSpace: "nowrap" }}>{fmtMonth(c.expiresAt)}</td>
                      <td className="num">{c.certsIssuedCount.toLocaleString()}</td>
                      <td style={{ whiteSpace: "nowrap" }}>
                        {c.retiredAt ? (
                          <span className="panel-note">Retired</span>
                        ) : hasQuiz ? (
                          <span className="approval-cell">
                            <span className="tag-approved">5 questions</span>
                            {isAdmin ? (
                              <Link href={quizEditorPath(c.id)} className="text-link">
                                Edit
                              </Link>
                            ) : null}
                          </span>
                        ) : c.eventId ? (
                          <Link href={`/reviewer/events/${c.eventId}`} className="text-link">
                            Event session
                          </Link>
                        ) : (
                          <span className="approval-cell">
                            <span className="tag tag-high">Missing</span>
                            {isAdmin ? (
                              <Link href={quizEditorPath(c.id)} className="text-link">
                                Add quiz
                              </Link>
                            ) : null}
                          </span>
                        )}
                      </td>
                      <td>{c.application.reviewedBy?.email ?? <span className="panel-note">Not recorded</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel">
        <div className="panel-heading-row">
          <div className="panel-heading-wrap">
            <h2 className="panel-heading">Approved events</h2>
            <span className="section-count">{approvedEvents.length}</span>
          </div>
          <span className="panel-note">Multi-session events</span>
        </div>
        {approvedEvents.length === 0 ? (
          <p className="empty-state">No approved events yet.</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table wide">
              <thead>
                <tr>
                  <th>Event</th>
                  <th>Company</th>
                  <th className="num">Hours</th>
                  <th>Approved</th>
                  <th className="num">Certificates</th>
                  <th>Reviewed by</th>
                  <th className="action-col">
                    <span className="sr-only">Open</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {approvedEvents.map((ev) => (
                  <tr key={ev.id}>
                    <td>
                      <span className="cell-course">{ev.name || "Untitled event"}</span>
                      <span className="cell-id">
                        {[ev.eventIdNumber, `${ev._count.sessions} session${ev._count.sessions === 1 ? "" : "s"}`]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </td>
                    <td>{ev.company.name}</td>
                    <td className="num">{ev.totalHours ? Number(ev.totalHours).toFixed(1) : "Not set"}</td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      {ev.approvedAt?.toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      }) ?? "Not recorded"}
                    </td>
                    <td className="num">{ev.certsIssuedCount.toLocaleString()}</td>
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
