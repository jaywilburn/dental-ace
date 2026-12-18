import Link from "next/link";
import type { CertSource, Prisma, VerificationStatus } from "@prisma/client";
import { ConsolePageHeader } from "@/components/console/console-shell";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { createSignedUrl } from "@/lib/storage";
import { formatHours } from "@/lib/protrack/progress";

/*
  My Certificates: every certificate on file (synced from DentalACE or
  uploaded), filterable by ?status=pending|verified|ace. The dashboard's
  "waiting for verification" step links to ?status=pending. Uploaded files
  download through short-lived signed links.
*/

const dateFmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });

const FILTERS = [
  { key: "all", label: "All" },
  { key: "pending", label: "Waiting for verification" },
  { key: "verified", label: "Verified" },
  { key: "ace", label: "From DentalACE" },
] as const;
type FilterKey = (typeof FILTERS)[number]["key"];

const FILTER_WHERE: Record<FilterKey, Prisma.CeCertificateWhereInput> = {
  all: {},
  pending: { verificationStatus: "PENDING" },
  verified: { verificationStatus: { not: "PENDING" } },
  ace: { source: "ACE" },
};

const SOURCE_LABEL: Record<CertSource, string> = {
  ACE: "DentalACE",
  ADA_CERP: "ADA CERP",
  AGD_PACE: "AGD PACE",
  UPLOADED: "Uploaded",
};

const VERIFICATION: Record<VerificationStatus, { label: string; cls: string }> = {
  AUTO: { label: "Verified", cls: "status-complete" },
  ADA_CERP_ACCEPTED: { label: "Accredited", cls: "status-complete" },
  AGD_PACE_ACCEPTED: { label: "Accredited", cls: "status-complete" },
  ADMIN_VERIFIED: { label: "Verified", cls: "status-complete" },
  PENDING: { label: "Pending", cls: "status-short" },
};

export default async function CertificatesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const user = await requireUser();
  const { status } = await searchParams;
  const filter: FilterKey = FILTERS.some((f) => f.key === status) ? (status as FilterKey) : "all";

  const [certificates, ...counts] = await Promise.all([
    prisma.ceCertificate.findMany({
      where: { licenseeId: user.id, ...FILTER_WHERE[filter] },
      orderBy: { completedAt: "desc" },
      select: {
        id: true, courseTitle: true, provider: true, source: true, category: true,
        hours: true, completedAt: true, verificationStatus: true, fileUrl: true,
      },
    }),
    ...FILTERS.map((f) => prisma.ceCertificate.count({ where: { licenseeId: user.id, ...FILTER_WHERE[f.key] } })),
  ]);

  // Short-lived signed download links for uploaded files. download:true forces
  // the browser to save the original file instead of opening it in a tab.
  const signedUrls = await Promise.all(
    certificates.map((c) =>
      c.fileUrl
        ? createSignedUrl("uploads", c.fileUrl, 300, { download: true }).catch(() => null)
        : Promise.resolve(null),
    ),
  );

  const allCount = counts[0] ?? 0;
  const totalHours = await prisma.ceCertificate.aggregate({ where: { licenseeId: user.id }, _sum: { hours: true } });

  return (
    <div className="page-wide">
      <ConsolePageHeader
        title="My Certificates"
        subtitle={`${allCount} certificate${allCount === 1 ? "" : "s"} on file · ${formatHours(Number(totalHours._sum.hours ?? 0))} total CE hours`}
        action={
          <Link href="/protrack/upload" className="primary-btn">
            Upload certificate
          </Link>
        }
      />

      <nav className="filter-chips" aria-label="Filter certificates">
        {FILTERS.map((f, i) => (
          <Link
            key={f.key}
            href={f.key === "all" ? "/protrack/certificates" : `/protrack/certificates?status=${f.key}`}
            className={f.key === filter ? "filter-chip active" : "filter-chip"}
            aria-current={f.key === filter ? "page" : undefined}
          >
            {f.label}
            <span className="filter-chip-count">{counts[i]}</span>
          </Link>
        ))}
      </nav>

      <section className="panel" style={{ padding: 0, overflow: "hidden" }}>
        {certificates.length === 0 ? (
          <p className="empty-state" style={{ padding: 24 }}>
            {filter === "all" ? (
              <>
                <strong>No certificates yet.</strong> Upload a CE certificate to start tracking your hours.
                Certificates from DentalACE courses appear here automatically.{" "}
                <Link href="/protrack/upload" className="text-link">
                  Upload your first certificate
                </Link>
              </>
            ) : (
              "No certificates match this filter."
            )}
          </p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Course</th>
                  <th>Provider</th>
                  <th>Category</th>
                  <th className="num">Hours</th>
                  <th>Completed</th>
                  <th>Status</th>
                  <th>File</th>
                </tr>
              </thead>
              <tbody>
                {certificates.map((cert, i) => {
                  const v = VERIFICATION[cert.verificationStatus];
                  return (
                    <tr key={cert.id}>
                      <td>
                        <span className="course-name">{cert.courseTitle}</span>
                        {cert.source === "ACE" ? (
                          <span className="auto-note">
                            <span className="auto-dot" aria-hidden="true" />
                            Added automatically from DentalACE
                          </span>
                        ) : (
                          <span className="lead-sub">{SOURCE_LABEL[cert.source]}</span>
                        )}
                      </td>
                      <td>{cert.provider}</td>
                      <td>{cert.category}</td>
                      <td className="num">{formatHours(Number(cert.hours))}</td>
                      <td>{dateFmt.format(cert.completedAt)}</td>
                      <td>
                        <span className={`status-pill ${v.cls}`}>{v.label}</span>
                      </td>
                      <td>
                        {signedUrls[i] ? (
                          <a href={signedUrls[i]!} download rel="noopener noreferrer" className="text-link">
                            Download
                          </a>
                        ) : (
                          <span className="field-hint">No file</span>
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
    </div>
  );
}
