import Link from "next/link";
import { ConsolePageHeader as PageHeader } from "@/components/console/console-shell";
import { requireCertificateLogAccess } from "@/lib/company/credit-guards";
import { prisma } from "@/lib/prisma";
import { createSignedUrl } from "@/lib/storage";
import { buildCertWhere } from "@/lib/certificates/query";
import { SelectField } from "@/components/ui/select-field";

/*
  Certificate Log — real listing of issued (passed) certificates for the
  company, searchable by attendee name/email, paginated, with short-lived
  signed-URL PDF downloads and a CSV export of the filtered set. Failed quiz
  attempts (passed=false) are excluded.
*/

const PAGE_SIZE = 25;

export default async function CertificateLogPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string; course?: string }>;
}) {
  // Redirects to /company/buy/credits when the company has neither credits
  // nor any issued certificates.
  const { user } = await requireCertificateLogAccess();
  const { q, page, course } = await searchParams;
  const pageNum = Math.max(1, Number(page ?? "1") || 1);
  const query = (q ?? "").trim();

  // Course filter options (this company's accredited courses). Retired courses
  // are left out, matching buildCertWhere, which hides their certificates.
  const companyCourses = await prisma.accreditedCourse.findMany({
    where: { companyId: user.companyId ?? "", retiredAt: null },
    orderBy: { approvedAt: "desc" },
    select: {
      id: true,
      courseIdNumber: true,
      application: { select: { courseTitle: true } },
    },
  });
  const courseFilter = companyCourses.some((c) => c.id === course)
    ? (course as string)
    : "";

  const where = buildCertWhere(user.companyId, query, courseFilter);

  const [total, certs] = await Promise.all([
    prisma.issuedCertificate.count({ where }),
    prisma.issuedCertificate.findMany({
      where,
      orderBy: { issuedAt: "desc" },
      skip: (pageNum - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: {
        course: {
          select: {
            courseIdNumber: true,
            application: { select: { courseTitle: true, ceHours: true } },
          },
        },
        event: { select: { name: true } },
      },
    }),
  ]);

  const rows = await Promise.all(
    certs.map(async (cert) => ({
      cert,
      downloadUrl: cert.certPdfUrl
        ? await createSignedUrl("certs", cert.certPdfUrl).catch(() => null)
        : null,
    })),
  );

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const filterParams = {
    ...(query ? { q: query } : {}),
    ...(courseFilter ? { course: courseFilter } : {}),
  };
  const pageHref = (n: number) =>
    `/company/certificates?${new URLSearchParams({ ...filterParams, page: String(n) })}`;

  return (
    <div className="page-wide">
      <PageHeader
        title="Certificate Log"
        subtitle={`${total} certificate${total === 1 ? "" : "s"} issued`}
        action={
          total > 0 ? (
            <a
              href={`/api/company/certificates/export${
                query || courseFilter ? `?${new URLSearchParams(filterParams)}` : ""
              }`}
              className="btn"
            >
              Export CSV
            </a>
          ) : undefined
        }
      />

      <form action="/company/certificates" method="get" className="filter-bar">
        <label className="filter-input-wrap">
          <SearchIcon />
          <span className="sr-only">Search attendee name or email</span>
          <input type="search" name="q" defaultValue={query} placeholder="Search attendee name or email" />
        </label>
        <SelectField
          name="course"
          defaultValue={courseFilter}
          size="sm"
          aria-label="Course"
          options={[
            { value: "", label: "All courses" },
            ...companyCourses.map((c) => ({
              value: c.id,
              label: c.application.courseTitle ?? c.courseIdNumber,
            })),
          ]}
        />
        <button type="submit" className="btn btn-primary">
          Apply
        </button>
        {query || courseFilter ? (
          <Link href="/company/certificates" className="filter-reset-btn">
            Reset
          </Link>
        ) : null}
      </form>

      <section className="panel" style={{ padding: 0, overflow: "hidden" }}>
        {rows.length === 0 ? (
          <p className="empty-state" style={{ padding: 24 }}>
            {query ? "No certificates match your search." : "No certificates issued yet."}
          </p>
        ) : (
          <div className="table-scroll">
            <table className="data-table wide">
              <thead>
                <tr>
                  <th>Issued</th>
                  <th>Attendee</th>
                  <th>Course</th>
                  <th className="num">CE hours</th>
                  <th>License</th>
                  <th className="action-col">Certificate</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ cert, downloadUrl }) => {
                  const hours = cert.ceHours
                    ? Number(cert.ceHours).toFixed(1)
                    : cert.course?.application.ceHours
                      ? Number(cert.course.application.ceHours).toFixed(1)
                      : null;
                  const license = [cert.licenseType, cert.licenseNumber].filter(Boolean).join(" ");
                  return (
                    <tr key={cert.id}>
                      <td style={{ whiteSpace: "nowrap" }}>
                        {cert.issuedAt.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                      </td>
                      <td>
                        <span className="cell-course">{cert.attendeeName}</span>
                        <span className="row-meta">{cert.attendeeEmail}</span>
                      </td>
                      <td>
                        {cert.course?.application.courseTitle ??
                          cert.course?.courseIdNumber ??
                          cert.event?.name ??
                          "Not recorded"}
                      </td>
                      <td className="num">{hours ?? "Not set"}</td>
                      <td>{license || <span className="row-meta">None given</span>}</td>
                      <td className="action-col">
                        {downloadUrl ? (
                          <a href={downloadUrl} className="open-btn" target="_blank" rel="noopener noreferrer">
                            Download PDF
                          </a>
                        ) : (
                          <span className="row-meta">Processing</span>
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

      {totalPages > 1 ? (
        <div className="pager">
          <span>
            Page {pageNum} of {totalPages}
          </span>
          <div className="row-actions">
            {pageNum > 1 ? (
              <Link className="btn" href={pageHref(pageNum - 1)}>
                Previous
              </Link>
            ) : null}
            {pageNum < totalPages ? (
              <Link className="btn" href={pageHref(pageNum + 1)}>
                Next
              </Link>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function SearchIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="11" cy="11" r="7" />
      <line x1="21" y1="21" x2="16.65" y2="16.65" />
    </svg>
  );
}
