import Link from "next/link";
import { ConsolePageHeader as PageHeader } from "@/components/console/console-shell";
import { requireDentalAce } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { resubmitApplication } from "@/lib/company/resubmit-actions";
import { courseAssetUrls } from "@/lib/courses/course-assets";
import { startCourseRenewal } from "@/lib/company/course-renewal";

// Renewal becomes available this many days before a course expires (and stays
// available after expiry). Reminder emails fire at 60/30 days.
const RENEW_WINDOW_DAYS = 90;

const RENEW_ERRORS: Record<string, string> = {
  renew_not_found: "That course could not be found.",
  already_renewed: "That course has already been renewed.",
  renewal_in_progress: "A renewal for that course is already in progress.",
  renew_failed: "Could not start the renewal. Please try again.",
  // Revise-and-resubmit (lib/company/resubmit-actions.ts).
  revise_not_found: "That application could not be found.",
  revise_not_allowed:
    "Only a rejected application can be revised. This one is not rejected.",
  revise_in_progress:
    "You already have a revision of that application in progress. Finish it from the wizard.",
  revise_failed: "Could not start the revision. Please try again.",
};

/*
  My Courses — lists every application + accredited course for the company.
  Pending applications show their submitted timestamp; approved courses show
  Course ID, title, expiry, cert-issued count, and the four deliverables:
  Course ID, attendee link, QR code, and approval letter (QR + letter via
  short-lived signed URLs from the uploads bucket; if the recorded object is
  missing because the post-approval upload failed, courseAssetUrls regenerates
  it on demand). The attendee link is same-origin, so it is rendered as a
  relative href and never depends on env configuration.
*/

export default async function MyCoursesPage({
  searchParams,
}: {
  searchParams: Promise<{ just?: string; error?: string }>;
}) {
  const user = await requireDentalAce();
  const { just, error } = await searchParams;

  if (!user.companyId) {
    return (
      <PageHeader title="My Courses" subtitle="No company is linked to your account." />
    );
  }

  const [applications, accreditedCourses] = await Promise.all([
    prisma.courseApplication.findMany({
      where: {
        companyId: user.companyId,
        status: { in: ["PENDING", "REJECTED"] },
        // Exclude inline event-scoped session applications (event-only path).
        eventId: null,
      },
      orderBy: { submittedAt: "desc" },
      take: 50,
    }),
    prisma.accreditedCourse.findMany({
      // eventId:null hides event-scoped session courses from the reusable list;
      // retiredAt:null hides courses an admin retired (lib/admin/course-retire.ts).
      where: { companyId: user.companyId, eventId: null, retiredAt: null },
      orderBy: { approvedAt: "desc" },
      take: 50,
      include: {
        application: { select: { courseTitle: true, ceHours: true } },
        company: { select: { name: true } },
      },
    }),
  ]);

  // Signed download URLs expire after 5 minutes; a missing object behind a
  // recorded path is regenerated on demand. A null means the asset path was
  // never recorded (pre-feature course) or regeneration failed (logged).
  const courses = await Promise.all(
    accreditedCourses.map(async (course) => ({
      ...course,
      attendeeUrl: `/attend/${course.attendeeLinkToken}`,
      ...(await courseAssetUrls({
        attendeeLinkToken: course.attendeeLinkToken,
        qrCodeUrl: course.qrCodeUrl,
        approvalLetterUrl: course.approvalLetterUrl,
        courseIdNumber: course.courseIdNumber,
        approvedAt: course.approvedAt,
        expiresAt: course.expiresAt,
        companyName: course.company.name,
        courseTitle:
          course.application.courseTitle ?? `Course ${course.courseIdNumber}`,
        ceHours: Number(course.application.ceHours ?? 0),
      })),
    })),
  );

  // Courses with a renewal already in flight (DRAFT or PENDING) can't be
  // renewed again; surface that instead of the Renew button.
  const courseIds = accreditedCourses.map((c) => c.id);
  const openRenewals = courseIds.length
    ? await prisma.courseApplication.findMany({
        where: {
          companyId: user.companyId,
          renewalOfCourseId: { in: courseIds },
          status: { in: ["PENDING", "DRAFT"] },
        },
        select: { renewalOfCourseId: true },
      })
    : [];
  const renewingCourseIds = new Set(
    openRenewals.map((r) => r.renewalOfCourseId),
  );
  const now = new Date();
  const pendingCount = applications.filter((a) => a.status === "PENDING").length;
  const monthYear = (d: Date) => d.toLocaleDateString("en-US", { month: "short", year: "numeric" });

  return (
    <div className="page-wide">
      <PageHeader
        title="My Courses"
        subtitle={`${accreditedCourses.length} approved · ${pendingCount} pending`}
        action={
          <Link href="/company/applications/new" className="btn btn-primary">
            New application
          </Link>
        }
      />

      {just === "submitted" ? (
        <p className="banner banner-ok" role="status">
          Application submitted. AADB has been notified and will review it shortly.
        </p>
      ) : null}
      {error ? (
        <p className="banner banner-error" role="alert">
          {RENEW_ERRORS[error] ?? "Something went wrong. Please try again."}
        </p>
      ) : null}

      <section className="panel" aria-labelledby="accredited-heading" style={{ padding: 0, overflow: "hidden" }}>
        <div className="panel-heading-row" style={{ padding: "18px 24px 0" }}>
          <div className="panel-heading-wrap">
            <h2 className="panel-heading" id="accredited-heading">Accredited courses</h2>
            <span className="section-count">{accreditedCourses.length}</span>
          </div>
          <span className="panel-note">Share the attendee link or QR code with your attendees</span>
        </div>
        {accreditedCourses.length === 0 ? (
          <p className="empty-state" style={{ padding: "18px 24px 24px" }}>
            No accredited courses yet. Courses appear here once AADB approves your application.
          </p>
        ) : (
          <div className="table-scroll" style={{ marginTop: 14 }}>
            <table className="data-table wide">
              <thead>
                <tr>
                  <th>Course</th>
                  <th>Approved</th>
                  <th>Expires</th>
                  <th className="num">Certificates issued</th>
                  <th>For attendees</th>
                  <th>Documents</th>
                </tr>
              </thead>
              <tbody>
                {courses.map((course) => {
                  const isSuperseded = course.supersededAt != null;
                  const daysToExpiry = Math.ceil(
                    (course.expiresAt.getTime() - now.getTime()) / 86_400_000,
                  );
                  const renewable = !isSuperseded && daysToExpiry <= RENEW_WINDOW_DAYS;
                  const renewalInProgress = renewingCourseIds.has(course.id);
                  const title =
                    course.application.courseTitle ?? `Course #${course.id.slice(0, 8)}`;
                  return (
                    <tr key={course.id}>
                      <td>
                        <span className="cell-course">{title}</span>
                        <span className="cell-id">{course.courseIdNumber}</span>
                      </td>
                      <td style={{ whiteSpace: "nowrap" }}>{monthYear(course.approvedAt)}</td>
                      <td style={{ whiteSpace: "nowrap" }}>
                        {monthYear(course.expiresAt)}
                        {isSuperseded ? (
                          <span className="tag" style={{ marginLeft: 6 }}>Renewed</span>
                        ) : daysToExpiry < 0 ? (
                          <span className="tag tag-critical" style={{ marginLeft: 6 }}>Expired</span>
                        ) : null}
                      </td>
                      <td className="num">{course.certsIssuedCount.toLocaleString("en-US")}</td>
                      <td>
                        <div className="deliverable-cell">
                          {course.qrViewUrl && course.qrDownloadUrl ? (
                            <span className="qr-block">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={course.qrViewUrl}
                                alt={`Attendee QR code for ${course.application.courseTitle ?? course.courseIdNumber}`}
                                width={88}
                                height={88}
                                className="qr-thumb"
                              />
                              <a href={course.qrDownloadUrl} className="text-link">
                                Download QR
                              </a>
                            </span>
                          ) : (
                            <span className="row-meta">QR unavailable</span>
                          )}
                          <a
                            href={course.attendeeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-link"
                          >
                            Attendee link
                          </a>
                        </div>
                      </td>
                      <td>
                        <div className="deliverable-links">
                          {course.letterDownloadUrl ? (
                            <a
                              href={course.letterDownloadUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-link"
                            >
                              Approval letter
                            </a>
                          ) : (
                            <span className="row-meta">Letter unavailable</span>
                          )}
                          <a
                            href={`/api/courses/${course.id}/badge`}
                            className="text-link"
                            title="Download marketing logo"
                          >
                            Marketing logo
                          </a>
                          <Link href={`/company/applications/${course.applicationId}`} className="text-link">
                            {/* Migrated courses have no application on file; the
                                detail page shows a course record instead. */}
                            {course.legacyId != null ? "Details" : "Application"}
                          </Link>
                          {isSuperseded ? (
                            <span className="row-meta">Renewed</span>
                          ) : renewalInProgress ? (
                            <span className="row-meta">Renewal in progress</span>
                          ) : renewable ? (
                            <form action={startCourseRenewal}>
                              <input type="hidden" name="courseId" value={course.id} />
                              <button type="submit" className="open-btn">
                                Renew
                              </button>
                            </form>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel" aria-labelledby="review-heading" style={{ padding: 0, overflow: "hidden" }}>
        <div className="panel-heading-row" style={{ padding: "18px 24px 0" }}>
          <div className="panel-heading-wrap">
            <h2 className="panel-heading" id="review-heading">In review</h2>
            <span className="section-count">{applications.length}</span>
          </div>
          <span className="panel-note">Not approved? Revise and resubmit for free</span>
        </div>
        {applications.length === 0 ? (
          <p className="empty-state" style={{ padding: "18px 24px 24px" }}>
            No applications waiting for review or needing changes.
          </p>
        ) : (
          <div className="table-scroll" style={{ marginTop: 14 }}>
            <table className="data-table wide">
              <thead>
                <tr>
                  <th>Course title</th>
                  <th>Submitted</th>
                  <th className="num">CE hours</th>
                  <th>Format</th>
                  <th>Status</th>
                  <th className="action-col">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {applications.map((app) => (
                  <tr key={app.id}>
                    <td className="cell-strong">{app.courseTitle ?? "Untitled draft"}</td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      {app.submittedAt
                        ? app.submittedAt.toLocaleDateString("en-US", { month: "short", day: "numeric" })
                        : "Not submitted"}
                    </td>
                    <td className="num">{app.ceHours ? Number(app.ceHours).toFixed(1) : "Not set"}</td>
                    <td>
                      {app.deliveryMethod ? (
                        <span className="format-pill">{app.deliveryMethod}</span>
                      ) : (
                        <span className="row-meta">Not set</span>
                      )}
                    </td>
                    <td>
                      {app.status === "PENDING" ? (
                        <span className="tag-pending">Waiting for review</span>
                      ) : (
                        <span className="tag-rejected">Not approved</span>
                      )}
                    </td>
                    <td className="action-col">
                      <div className="row-actions" style={{ justifyContent: "flex-end" }}>
                        <Link href={`/company/applications/${app.id}`} className="open-btn">
                          View
                        </Link>
                        {app.status === "REJECTED" ? (
                          <form action={resubmitApplication}>
                            <input type="hidden" name="applicationId" value={app.id} />
                            <button type="submit" className="btn btn-primary">
                              Revise and resubmit
                            </button>
                          </form>
                        ) : null}
                      </div>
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
