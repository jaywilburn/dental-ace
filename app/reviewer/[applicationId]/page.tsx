import { notFound } from "next/navigation";
import { z } from "zod";
import Link from "next/link";
import { ConsolePageHeader as PageHeader } from "@/components/console/console-shell";
import { requireStaff } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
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
import {
  DetailSection,
  QuizPreviewCard,
} from "@/components/application-form/detail-section";
import { approveApplication, rejectApplication } from "@/lib/reviewer/actions";
import { reopenApplication } from "@/lib/reviewer/reopen-actions";
import { Button, FormActions } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { liveApprovalsFor } from "@/lib/reviewer/committee";
import { canVote, tallyState } from "@/lib/reviewer/committee-rules";
import {
  CommitteeNotice,
  CommitteePanel,
  approveLabel,
} from "@/components/reviewer/committee-panel";

/*
  Application review detail. Shows all fields read-only with approve/reject
  controls. Quiz preview lives in its own column. Approve casts a committee
  vote; the third approval generates the Course ID + assets via the reviewer
  action. Reject requires notes >= 10 chars. Admins see the tally, no forms.
  Parses with the tolerant read schema so applications submitted before the
  2026-06 form changes (old formats, duration, ADA CERP) stay reviewable.
*/
export default async function ReviewerApplicationPage({
  params,
  searchParams,
}: {
  params: Promise<{ applicationId: string }>;
  searchParams: Promise<{ error?: string; ok?: string }>;
}) {
  const viewer = await requireStaff("REVIEWER");
  const { applicationId } = await params;
  const { error, ok } = await searchParams;

  // The id is a UUID column; a malformed one (a typo, a truncated link) makes
  // Prisma throw instead of reaching notFound(). Send it to the 404 instead.
  if (!z.guid().safeParse(applicationId).success) notFound();

  const app = await prisma.courseApplication.findUnique({
    where: { id: applicationId },
    include: {
      company: { select: { name: true } },
      accreditedCourse: { select: { courseIdNumber: true } },
    },
  });
  if (!app) notFound();

  // Courses migrated from the previous ACE records system carry a stub
  // application_data (no original application exists), so there is nothing to
  // review. Show a neutral course-record view instead of a parse error.
  if (isLegacyApplicationData(app.applicationData)) {
    const adminAdded = isAdminAddedApplicationData(app.applicationData);
    return (
      <>
        <PageHeader
          title="Application Review"
          subtitle={`${app.company.name} · ${adminAdded ? "Added by an admin" : "Migrated course"}`}
          action={
            <Link href="/reviewer" className="btn">Back to queue</Link>
          }
        />
        <div className="max-w-2xl space-y-5">
          <div className="panel">
            <h2 className="panel-heading" style={{ marginBottom: 6 }}>
              {adminAdded ? "Added by an admin" : "Migrated course"}
            </h2>
            <p className="field-hint">
              {adminAdded
                ? "This course was approved for CE outside DentalACE One and added by an admin. Its application is not on file, so there is no application to review. The course record below shows the details entered when it was added."
                : "This course was migrated from the previous ACE records system. The original application predates DentalACE One and is not on file, so there is no application to review. The course record below shows the imported data."}
            </p>
          </div>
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
          title="Application Review"
          subtitle={`${app.company.name} · Application data is malformed`}
        />
        <pre className="banner banner-error mono" style={{ whiteSpace: "pre-wrap" }}>
          {parsed.error.message}
        </pre>
        <Link href="/reviewer" className="btn">Back to queue</Link>
      </>
    );
  }
  const data = parsed.data;
  const [attachments, approvals] = await Promise.all([
    resolveAttachmentLinks(data),
    app.status === "PENDING"
      ? liveApprovalsFor({ kind: "application", id: app.id })
      : Promise.resolve([]),
  ]);
  const viewerCanVote = canVote(viewer);
  const tally = tallyState(approvals, viewer.id);
  const myApproval = approvals.find((a) => a.reviewerId === viewer.id);

  return (
    <>
      <PageHeader
        title="Application Review"
        subtitle={`${data.courseTitle} · ${app.company.name} · All ${countFields(data)} fields displayed`}
        action={
          <Link href="/reviewer" className="btn">Back to queue</Link>
        }
      />

      {ok === "reopened" ? (
        <div role="status" className="banner banner-ok">
          This application is back in the review queue and the provider has been
          notified.
        </div>
      ) : null}

      <div className="page-wide grid gap-5 lg:grid-cols-[2fr_1fr]">
        <div className="space-y-5">
          <DetailSection title="Organization & Contact" rows={organizationRows(data)} />

          <DetailSection
            title="Section A: Course Information (Fields 1-12)"
            rows={courseInfoRows(data)}
          />

          <DetailSection
            title="Section B: Course Creator (Fields 13-20)"
            rows={creatorRows(data)}
          />

          <DetailSection
            title="Section C: Presenters (Fields 21-28)"
            rows={presenterRows(data)}
          />

          <AttachmentsCard title="Attachments" links={attachments} />
        </div>

        <div className="space-y-5">
          <QuizPreviewCard title="Quiz Preview (Fields 29-32)" quiz={data.quiz} />

          {app.status === "PENDING" ? (
            <div className="detail-stack">
              <CommitteeNotice error={error} />
              <CommitteePanel approvals={approvals} tally={tally} viewerCanVote={viewerCanVote} />
              {error === "reason_required" ? (
                <p className="banner banner-error" style={{ marginBottom: 0 }}>
                  Rejection requires reviewer notes of at least 10 characters.
                </p>
              ) : null}
              {!viewerCanVote ? null : myApproval ? (
                <div className="panel vote-done">
                  <p className="panel-heading" style={{ marginBottom: 4 }}>
                    You approved this on{" "}
                    {myApproval.createdAt.toLocaleDateString("en-US", {
                      month: "long",
                      day: "numeric",
                      year: "numeric",
                    })}
                  </p>
                  <p className="field-hint">
                    It needs {tally.remaining} more committee approval
                    {tally.remaining === 1 ? "" : "s"}. You can still reject it below.
                  </p>
                </div>
              ) : (
              <form action={approveApplication} className="panel">
                <input type="hidden" name="applicationId" value={app.id} />
                <FieldGroup>
                  <Field>
                    <FieldLabel htmlFor="approve-reviewerNotes">Reviewer notes (internal)</FieldLabel>
                    <Textarea
                      id="approve-reviewerNotes"
                      name="reviewerNotes"
                      defaultValue="Course materials are thorough. Objectives clearly meet AADB guidelines. Approve."
                      rows={3}
                    />
                  </Field>
                </FieldGroup>
                <FormActions divider={false}>
                  <Button type="submit" variant="approve">{approveLabel(tally, "course")}</Button>
                </FormActions>
              </form>
              )}

              {viewerCanVote ? (
              <form action={rejectApplication} className="panel">
                <input type="hidden" name="applicationId" value={app.id} />
                <FieldGroup>
                  <Field>
                    <FieldLabel htmlFor="reject-reason" required>
                      Rejection reason (sent to company)
                    </FieldLabel>
                    <Textarea
                      id="reject-reason"
                      name="reason"
                      required
                      minLength={10}
                      rows={3}
                      placeholder="Explain why this application doesn't meet AADB accreditation standards."
                    />
                  </Field>
                </FieldGroup>
                <FormActions divider={false}>
                  <Button type="submit" variant="critical">
                    Reject
                  </Button>
                </FormActions>
              </form>
              ) : null}

              <div className="sidebar-callout">
                <p className="callout-title">On the third approval</p>
                <p>
                  Course ID generated (ACE-YYYY-#####). QR code and approval letter PDF
                  generated, uploaded to Storage, and emailed to the company. Earlier
                  approvals keep it in the queue for the rest of the committee.
                </p>
              </div>
            </div>
          ) : (
            <div className="panel">
              <div className="panel-heading-row" style={{ marginBottom: 8 }}>
                <h2 className="panel-heading">Decision</h2>
                <span className={app.status === "REJECTED" ? "tag-rejected" : app.status === "APPROVED" ? "tag-approved" : "tag-pending"}>
                  Already {app.status.toLowerCase()}
                </span>
              </div>
              {app.status === "REJECTED" ? (
                <form action={reopenApplication} className="inset" style={{ marginTop: 0, marginBottom: 12 }}>
                  <input type="hidden" name="applicationId" value={app.id} />
                  <FieldGroup>
                    <Field>
                      <FieldLabel htmlFor="reopen-reason" required>
                        Reopen for review (reason recorded in the audit log, not sent
                        to the provider)
                      </FieldLabel>
                      <Textarea
                        id="reopen-reason"
                        name="reason"
                        required
                        minLength={10}
                        rows={2}
                        placeholder="e.g. Rejected in error; the application was complete."
                      />
                    </Field>
                  </FieldGroup>
                  <FormActions divider={false}>
                    <Button type="submit">Reopen for review</Button>
                  </FormActions>
                </form>
              ) : null}
              <p className="field-hint">
                Reviewed{" "}
                {app.reviewedAt?.toLocaleDateString("en-US", {
                  month: "long",
                  day: "numeric",
                  year: "numeric",
                })}
                . Notes: {app.reviewerNotes ?? "None"}
              </p>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

function countFields(data: unknown): number {
  // Marketing-y label: the form is split into 32 conceptual fields.
  void data;
  return 32;
}
