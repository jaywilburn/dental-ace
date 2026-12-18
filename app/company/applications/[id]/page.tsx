import { notFound } from "next/navigation";
import Link from "next/link";
import { z } from "zod";
import { ConsolePageHeader as PageHeader } from "@/components/console/console-shell";
import { requireDentalAce } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { resubmitApplication } from "@/lib/company/resubmit-actions";
import { applicationDataReadSchema } from "@/lib/forms/application/schemas";
import {
  courseInfoRows,
  creatorRows,
  organizationRows,
  presenterRows,
} from "@/lib/forms/application/detail-rows";
import { resolveAttachmentLinks } from "@/lib/forms/application/attachments";
import {
  isAdminAddedApplicationData,
  isLegacyApplicationData,
  legacyCourseRows,
} from "@/lib/forms/application/legacy";
import { AttachmentsCard } from "@/components/application-form/attachments-card";
import { Button } from "@/components/ui/button";
import {
  DetailSection,
  QuizPreviewCard,
} from "@/components/application-form/detail-section";

/*
  Read-only application detail for the company that submitted it. Lets a
  CE provider re-read everything they submitted (organization, course,
  creator, presenters, quiz, attachments) after submission. Viewing never
  touches credits: credits gate NEW submissions only, so there is no
  requireApplicationCredits() here, only the DentalACE entitlement guard plus
  a company-ownership check. Drafts are excluded; they resume through the
  application form flow instead.
*/

const idSchema = z.string().uuid();

export default async function CompanyApplicationDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireDentalAce();
  const { id } = await params;

  const parsedId = idSchema.safeParse(id);
  if (!parsedId.success || !user.companyId) notFound();

  const app = await prisma.courseApplication.findFirst({
    where: {
      id: parsedId.data,
      companyId: user.companyId,
      status: { not: "DRAFT" },
    },
    include: {
      accreditedCourse: { select: { courseIdNumber: true } },
    },
  });
  if (!app) notFound();

  const submittedLabel = app.submittedAt
    ? app.submittedAt.toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric",
      })
    : null;

  const backLink = (
    <Link href="/company/courses" className="btn">
      Back to My Courses
    </Link>
  );

  // Courses migrated from the previous ACE records system carry a stub
  // application_data (no original application exists), so render a neutral
  // course-record view instead of trying to parse a full submission.
  if (isLegacyApplicationData(app.applicationData)) {
    const adminAdded = isAdminAddedApplicationData(app.applicationData);
    return (
      <>
        <PageHeader
          title="Application Details"
          subtitle={app.courseTitle ?? (adminAdded ? "Approved course" : "Migrated course")}
          action={backLink}
        />
        <div className="stack" style={{ maxWidth: 720 }}>
          <section className="panel">
            <h2 className="panel-heading" style={{ marginBottom: 6 }}>
              {adminAdded ? "Added by AADB" : "Migrated course"}
            </h2>
            <p className="field-hint" style={{ fontSize: 13, lineHeight: "19px" }}>
              {adminAdded
                ? "This course was approved for CE outside DentalACE One and added to your account by AADB. Its original application is not on file, so full application details are not available. The course record below shows its details."
                : "This course was migrated from the previous ACE records system. The original application predates DentalACE One and is not on file, so full application details are not available. The course record below shows the imported data."}{" "}
              If you have questions about this course, contact info@dentalace.org.
            </p>
          </section>
          <DetailSection
            title="Course Record"
            rows={legacyCourseRows({
              courseTitle: app.courseTitle,
              ceHours: app.ceHours == null ? null : Number(app.ceHours),
              courseType: app.courseType,
              deliveryMethod: app.deliveryMethod,
              status: app.status,
              approvedAt: app.reviewedAt,
              courseIdNumber: app.accreditedCourse?.courseIdNumber ?? null,
            })}
          />
        </div>
      </>
    );
  }

  const parsed = applicationDataReadSchema.safeParse(app.applicationData);
  if (!parsed.success) {
    return (
      <>
        <PageHeader
          title="Application Details"
          subtitle={app.courseTitle ?? "Submitted application"}
          action={backLink}
        />
        <p className="banner banner-error" role="alert">
          We could not display this application&apos;s saved data. Please contact info@dentalace.org and we
          will look into it.
        </p>
      </>
    );
  }
  const data = parsed.data;
  const attachments = await resolveAttachmentLinks(data);

  return (
    <>
      <PageHeader
        title="Application Details"
        subtitle={
          submittedLabel
            ? `${data.courseTitle} · Submitted ${submittedLabel}`
            : data.courseTitle
        }
        action={backLink}
      />

      <div className="detail-grid page-wide">
        <div className="stack">
          <DetailSection title="Organization & Contact" rows={organizationRows(data)} />

          <DetailSection title="Course Information" rows={courseInfoRows(data)} />

          <DetailSection title="Course Creator" rows={creatorRows(data)} />

          <DetailSection title="Presenters" rows={presenterRows(data)} />

          <AttachmentsCard title="Attachments" links={attachments} />
        </div>

        <div className="stack">
          <StatusCard
            status={app.status}
            submittedLabel={submittedLabel}
            reviewedAt={app.reviewedAt}
            reviewerNotes={app.reviewerNotes}
            applicationId={app.id}
            courseIdNumber={app.accreditedCourse?.courseIdNumber ?? null}
          />

          <QuizPreviewCard title="Quiz Questions" quiz={data.quiz} />
        </div>
      </div>
    </>
  );
}

function StatusCard({
  applicationId,
  status,
  submittedLabel,
  reviewedAt,
  reviewerNotes,
  courseIdNumber,
}: {
  applicationId: string;
  status: string;
  submittedLabel: string | null;
  reviewedAt: Date | null;
  reviewerNotes: string | null;
  courseIdNumber: string | null;
}) {
  const reviewedLabel = reviewedAt
    ? reviewedAt.toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric",
      })
    : null;

  return (
    <section className="panel" aria-labelledby="status-heading">
      <div className="panel-heading-row" style={{ marginBottom: 10 }}>
        <h2 className="panel-heading" id="status-heading">Status</h2>
        <StatusBadge status={status} />
      </div>

      <div className="stack-tight">
        {submittedLabel ? <p className="field-hint">Submitted {submittedLabel}.</p> : null}

        {status === "PENDING" ? (
          <p className="field-hint">
            AADB is reviewing this application. You will receive an email when a decision is made.
          </p>
        ) : null}

        {status === "APPROVED" ? (
          <>
            {reviewedLabel ? <p className="field-hint">Approved {reviewedLabel}.</p> : null}
            {courseIdNumber ? (
              <p className="field-hint">
                Course ID: <span className="mono cell-strong">{courseIdNumber}</span>
              </p>
            ) : null}
            <p className="field-hint">
              Deliverables (attendee link, QR code, approval letter) are on{" "}
              <Link href="/company/courses" className="text-link">
                My Courses
              </Link>
              .
            </p>
          </>
        ) : null}
      </div>

      {status === "REJECTED" ? (
        <div className="feedback-box is-rejected">
          <p className="feedback-title">Reviewer feedback{reviewedLabel ? ` (${reviewedLabel})` : ""}</p>
          <p className="feedback-body">{reviewerNotes ?? "No feedback was recorded for this decision."}</p>
          <form action={resubmitApplication} className="feedback-actions">
            <input type="hidden" name="applicationId" value={applicationId} />
            <Button type="submit" size="sm">
              Revise and resubmit
            </Button>
            <span className="field-hint">Your original credit still covers this, so no new credit is required.</span>
          </form>
        </div>
      ) : null}
    </section>
  );
}

function StatusBadge({ status }: { status: string }) {
  if (status === "APPROVED") return <span className="tag-approved">Approved</span>;
  if (status === "REJECTED") return <span className="tag-rejected">Not approved</span>;
  return <span className="tag-pending">Waiting for review</span>;
}
