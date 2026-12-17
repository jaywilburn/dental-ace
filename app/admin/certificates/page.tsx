import Link from "next/link";
import { ConsolePageHeader as PageHeader } from "@/components/console/console-shell";
import { requireStaff } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { createSignedUrl } from "@/lib/storage";
import { regenerateCertificateAction } from "@/lib/certificates/regenerate-actions";
import { REGENERATE_REASON_MAX, certificateSearchWhere } from "@/lib/certificates/regenerate-rules";
import { Button, FormActions } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { CheckboxRow, Textarea } from "@/components/ui/input";

/*
  Admin certificate lookup with a "Generate PDF" control
  (lib/certificates/regenerate-actions.ts). About 4,800 certificates came over
  in the legacy import without a PDF, so their attendees had nothing to download
  and providers had no link in the Certificate Log. Search by attendee email,
  name, legacy number or certificate id; nothing loads until there is a search.

  Hidden duplicate legacy copies are left out, as in the Certificate Log. Event
  certificates are listed but cannot be regenerated here; every one of them got
  its PDF at issue.
*/

const LIMIT = 50;

function formatDate(d: Date): string {
  return d.toLocaleDateString("en-US", { dateStyle: "medium", timeZone: "UTC" });
}

export default async function AdminCertificatesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; ok?: string; error?: string }>;
}) {
  await requireStaff("ADMIN");
  // Next already decodes searchParams; never decode them again.
  const { q = "", ok, error } = await searchParams;
  const where = certificateSearchWhere(q);

  const certs = where
    ? await prisma.issuedCertificate.findMany({
        where,
        orderBy: { issuedAt: "desc" },
        take: LIMIT + 1,
        select: {
          id: true,
          attendeeName: true,
          attendeeEmail: true,
          legacyCertNumber: true,
          issuedAt: true,
          certPdfUrl: true,
          eventId: true,
          company: { select: { id: true, name: true } },
          course: { select: { courseIdNumber: true, application: { select: { courseTitle: true } } } },
          event: { select: { name: true, eventIdNumber: true } },
        },
      })
    : [];
  const truncated = certs.length > LIMIT;
  const shown = certs.slice(0, LIMIT);
  const downloads = await Promise.all(
    shown.map((c) => (c.certPdfUrl ? createSignedUrl("certs", c.certPdfUrl).catch(() => null) : null)),
  );

  return (
    <div className="page-wide">
      <PageHeader
        title="Certificates"
        subtitle="Find an attendee's certificate, download it, or create and email its PDF"
      />

      <form method="get" className="row-actions" style={{ marginBottom: 14, maxWidth: 560, flexWrap: "nowrap" }}>
        <label className="field-label" style={{ flex: 1, minWidth: 0 }}>
          <span className="sr-only">Search certificates</span>
          <input
            id="cert-search"
            name="q"
            defaultValue={q}
            placeholder="Attendee email, name, or certificate ID"
            style={{ marginTop: 0 }}
          />
        </label>
        <button type="submit" className="btn btn-primary">
          Search
        </button>
      </form>

      {ok ? (
        <p className="banner banner-ok" role="status">
          {ok}
        </p>
      ) : null}
      {error ? (
        <p className="banner banner-error" role="alert">
          {error}
        </p>
      ) : null}

      <section className="panel" aria-label="Certificate results" style={{ padding: 0, overflow: "hidden" }}>
        {!where ? (
          <p className="empty-state" style={{ padding: 24 }}>
            Search above by attendee email, name, legacy number or certificate ID to see their certificates.
          </p>
        ) : shown.length === 0 ? (
          <p className="empty-state" style={{ padding: 24 }}>
            <strong>No certificates match &ldquo;{q}&rdquo;.</strong> Attendees sometimes use a different email; try
            their last name.
          </p>
        ) : (
          <div className="table-scroll">
            <table className="data-table" style={{ minWidth: 820 }}>
              <thead>
                <tr>
                  <th>Attendee</th>
                  <th>Course or event</th>
                  <th>Company</th>
                  <th className="num">Issued</th>
                  <th>PDF</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((c, i) => {
                  const title = c.course?.application.courseTitle ?? c.event?.name ?? "Untitled";
                  const idNumber = c.course?.courseIdNumber ?? c.event?.eventIdNumber ?? null;
                  const download = downloads[i];
                  return (
                    <tr key={c.id}>
                      <td>
                        <span className="cell-course">{c.attendeeName}</span>
                        <span className="cell-sub">
                          {c.attendeeEmail}
                        </span>
                      </td>
                      <td>
                        <span className="cell-course">{title}</span>
                        <span className="cell-id">
                          {c.eventId ? "Event" : "Course"}
                          {idNumber ? ` · ${idNumber}` : ""}
                        </span>
                        {c.legacyCertNumber ? (
                          <span className="cell-id" style={{ display: "block" }}>
                            Legacy {c.legacyCertNumber}
                          </span>
                        ) : null}
                      </td>
                      <td>
                        <Link href={`/admin/companies/${c.company.id}`} className="text-link">
                          {c.company.name}
                        </Link>
                      </td>
                      <td className="num" style={{ whiteSpace: "nowrap" }}>
                        {formatDate(c.issuedAt)}
                      </td>
                      <td>
                        {download ? (
                          <a href={download} className="text-link" target="_blank" rel="noopener noreferrer">
                            Download
                          </a>
                        ) : (
                          <span className="tag tag-high">No PDF</span>
                        )}
                      </td>
                      <td>
                        {c.eventId ? (
                          <span className="field-hint">Not available for events</span>
                        ) : (
                          <details className="group">
                            <summary className={c.certPdfUrl ? "btn" : "btn btn-primary"}>
                              <span className="group-open:hidden">{c.certPdfUrl ? "Regenerate PDF" : "Generate PDF"}</span>
                              <span className="hidden group-open:inline">Cancel</span>
                            </summary>
                            <form action={regenerateCertificateAction} className="inset" style={{ width: 288 }}>
                              <input type="hidden" name="certificateId" value={c.id} />
                              <input type="hidden" name="q" value={q} />
                              <FieldGroup>
                                <FieldDescription>
                                  Creates the certificate PDF from the current course details and saves it, so the
                                  provider can download it too. Recorded in the Audit Log.
                                </FieldDescription>
                                <CheckboxRow name="sendEmail" defaultChecked>
                                  <span style={{ wordBreak: "break-all" }}>Email it to {c.attendeeEmail}</span>
                                </CheckboxRow>
                                <Field>
                                  <FieldLabel htmlFor={`regen-${c.id}-reason`} required>
                                    Reason
                                  </FieldLabel>
                                  <Textarea
                                    id={`regen-${c.id}-reason`}
                                    name="reason"
                                    required
                                    maxLength={REGENERATE_REASON_MAX}
                                    rows={2}
                                    placeholder="e.g. Attendee never received it"
                                  />
                                </Field>
                                <FormActions divider={false}>
                                  <Button type="submit" size="sm">
                                    {c.certPdfUrl ? "Regenerate PDF" : "Generate PDF"}
                                  </Button>
                                </FormActions>
                              </FieldGroup>
                            </form>
                          </details>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {truncated ? (
        <p className="field-hint" style={{ marginTop: 12 }}>
          Showing the newest {LIMIT}. Search by full email or certificate ID to narrow it down.
        </p>
      ) : null}
    </div>
  );
}
