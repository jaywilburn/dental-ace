import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ConsolePageHeader as PageHeader } from "@/components/console/console-shell";
import { AddCourseForm } from "@/components/admin/add-course-form";
import { Button } from "@/components/ui/button";
import { requireStaff } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { addApprovedCourse, discardCourseDraft } from "@/lib/admin/course-add";
import { parseDraftValues, todayIso } from "@/lib/admin/course-add-rules";
import { memberDisplayName } from "@/lib/admin/company-members";

/*
  ADMIN-only: add an already-approved course to a company's dashboard, for a
  course accredited outside this site's review queue (first use: DA236 for
  Emme Sanders RDH, approved before DentalACE One and never imported). Reached
  from the Courses section on /admin/companies/[id]. The action and its rules
  live in lib/admin/course-add.ts and lib/admin/course-add-rules.ts.

  ?draft=<id> continues a saved draft (admin_course_drafts). A draft id that
  doesn't belong to this company, or was discarded, simply opens a blank form.
*/

export default async function AdminAddCoursePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ draft?: string; ok?: string }>;
}) {
  await requireStaff("ADMIN");
  const { id } = await params;
  const { draft: draftParam, ok } = await searchParams;
  // The PK is a UUID column; a malformed id would make Prisma throw.
  if (!z.guid().safeParse(id).success) notFound();

  const company = await prisma.company.findUnique({ where: { id }, select: { id: true, name: true } });
  if (!company) notFound();

  const draft = z.guid().safeParse(draftParam).success
    ? await prisma.adminCourseDraft.findFirst({
        where: { id: draftParam, companyId: company.id },
        select: {
          id: true,
          values: true,
          updatedAt: true,
          updatedBy: { select: { email: true, firstName: true, lastName: true } },
        },
      })
    : null;
  const savedAt = draft?.updatedAt.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/Chicago",
    timeZoneName: "short",
  });

  return (
    <div className="page-wide">
      <PageHeader
        title="Add Approved Course"
        subtitle={company.name}
        action={
          <Link href={`/admin/companies/${company.id}?tab=courses`} className="btn">
            Back to {company.name}
          </Link>
        }
      />
      <div style={{ maxWidth: 860 }}>
        <div className="inset" style={{ marginTop: 0, marginBottom: 18 }}>
          <p className="field-hint" style={{ fontSize: 12.5, lineHeight: "19px" }}>
            For a course that is already approved for CE but isn&apos;t on this site yet, such as one accredited
            before DentalACE One. It appears on {company.name}&apos;s dashboard right away, with its attendee link, QR
            code and approval letter. The attendee link works as soon as the company has certificates to issue.
          </p>
        </div>
        {draft ? (
          <div
            className={ok === "draft-saved" ? "banner banner-ok" : "banner"}
            style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}
          >
            <p role={ok === "draft-saved" ? "status" : undefined} style={{ flex: "1 1 320px" }}>
              {ok === "draft-saved" ? "Draft saved. " : "Continuing a draft. "}
              Last saved {savedAt} by {memberDisplayName(draft.updatedBy)}. Only admins can see it.
            </p>
            {/* Opening this is the confirm step, like Retire on the company page. */}
            <details className="group" style={{ flexShrink: 0 }}>
              <summary className="btn btn-critical">
                <span className="group-open:hidden">Discard draft</span>
                <span className="hidden group-open:inline">Keep draft</span>
              </summary>
              <form
                action={discardCourseDraft}
                className="row-actions"
                style={{ marginTop: 8, justifyContent: "flex-end" }}
              >
                <input type="hidden" name="companyId" value={company.id} />
                <input type="hidden" name="draftId" value={draft.id} />
                <span style={{ color: "var(--crit-text)" }}>Delete this draft? This can&apos;t be undone.</span>
                <Button type="submit" variant="critical" size="sm">
                  Discard
                </Button>
              </form>
            </details>
          </div>
        ) : null}
        <AddCourseForm
          // Remount on every save (and on switching drafts) so the form's
          // defaults are the values just stored, not the ones it mounted with.
          key={draft ? `${draft.id}:${draft.updatedAt.getTime()}` : "new"}
          action={addApprovedCourse}
          companyId={company.id}
          today={todayIso()}
          draftId={draft?.id}
          draftValues={draft ? parseDraftValues(draft.values) : undefined}
        />
      </div>
    </div>
  );
}
