import Link from "next/link";
import { ConsolePageHeader as PageHeader } from "@/components/console/console-shell";
import { requireStaff } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { createSignedUrl } from "@/lib/storage";
import { regenerateCertificateAction } from "@/lib/certificates/regenerate-actions";
import { REGENERATE_REASON_MAX, certificateSearchWhere } from "@/lib/certificates/regenerate-rules";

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

      <form method="get" className="mb-4 flex max-w-xl gap-2">
        <label htmlFor="cert-search" className="sr-only">
          Search certificates
        </label>
        <input
          id="cert-search"
          name="q"
          defaultValue={q}
          placeholder="Attendee email, name, or certificate ID"
          className="min-h-9 flex-1 rounded-md border border-border bg-white px-3 text-[13px]"
        />
        <button
          type="submit"
          className="rounded-md bg-navy px-4 text-[12px] font-semibold text-white hover:opacity-90"
        >
          Search
        </button>
      </form>

      {ok ? (
        <div className="mb-4 rounded-md border border-emerald-400 bg-emerald-50 px-4 py-2.5 text-[13px] text-emerald-700">
          {ok}
        </div>
      ) : null}
      {error ? (
        <div className="mb-4 rounded-md border border-red-400 bg-red-50 px-4 py-2.5 text-[13px] text-red-700">
          {error}
        </div>
      ) : null}

      <div className="overflow-x-auto rounded-lg border border-border bg-white">
        {!where ? (
          <p className="px-4 py-10 text-center text-[12px] text-text-muted">
            Search for an attendee to see their certificates.
          </p>
        ) : shown.length === 0 ? (
          <p className="px-4 py-10 text-center text-[12px] text-text-muted">
            No certificates match &ldquo;{q}&rdquo;. Attendees sometimes use a different email; try their last name.
          </p>
        ) : (
          <table className="w-full min-w-[820px] text-[12px]">
            <thead>
              <tr className="border-b border-border bg-surface text-left text-[10px] uppercase tracking-wide text-text-muted">
                <th className="px-4 py-2 font-semibold">Attendee</th>
                <th className="px-4 py-2 font-semibold">Course or event</th>
                <th className="px-4 py-2 font-semibold">Company</th>
                <th className="px-4 py-2 font-semibold">Issued</th>
                <th className="px-4 py-2 font-semibold">PDF</th>
                <th className="px-4 py-2 font-semibold">Action</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((c, i) => {
                const title = c.course?.application.courseTitle ?? c.event?.name ?? "Untitled";
                const idNumber = c.course?.courseIdNumber ?? c.event?.eventIdNumber ?? null;
                const download = downloads[i];
                return (
                  <tr key={c.id} className="border-b border-border align-top last:border-b-0">
                    <td className="px-4 py-2 text-navy">
                      <span className="font-medium">{c.attendeeName}</span>
                      <span className="block break-all text-[11px] text-text-muted">{c.attendeeEmail}</span>
                    </td>
                    <td className="px-4 py-2 text-text-mid">
                      <span className="block">{title}</span>
                      <span className="block text-[11px] text-text-muted">
                        {c.eventId ? "Event" : "Course"}
                        {idNumber ? ` · ${idNumber}` : ""}
                      </span>
                      {c.legacyCertNumber ? (
                        <span className="block text-[11px] text-text-muted">{c.legacyCertNumber}</span>
                      ) : null}
                    </td>
                    <td className="px-4 py-2 text-text-mid">
                      <Link href={`/admin/companies/${c.company.id}`} className="text-ace-dark underline">
                        {c.company.name}
                      </Link>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2 text-text-muted tabular-nums">
                      {formatDate(c.issuedAt)}
                    </td>
                    <td className="px-4 py-2">
                      {download ? (
                        <a href={download} className="text-ace-dark underline" target="_blank" rel="noopener noreferrer">
                          Download
                        </a>
                      ) : (
                        <span className="text-text-muted">None</span>
                      )}
                    </td>
                    <td className="px-4 py-2">
                      {c.eventId ? (
                        <span className="text-[11px] text-text-muted">Not available for events</span>
                      ) : (
                        <details className="group">
                          <summary className="inline-flex min-h-9 cursor-pointer list-none items-center rounded-md border border-border bg-white px-3 text-[12px] font-semibold text-navy hover:bg-surface sm:min-h-8 [&::-webkit-details-marker]:hidden">
                            <span className="group-open:hidden">{c.certPdfUrl ? "Regenerate PDF" : "Generate PDF"}</span>
                            <span className="hidden group-open:inline">Cancel</span>
                          </summary>
                          <form
                            action={regenerateCertificateAction}
                            className="mt-3 w-72 space-y-3 rounded-md border border-border bg-surface p-3"
                          >
                            <input type="hidden" name="certificateId" value={c.id} />
                            <input type="hidden" name="q" value={q} />
                            <p className="text-pretty text-[11px] text-text-mid">
                              Creates the certificate PDF from the current course details and saves it, so the
                              provider can download it too. Recorded in the Audit Log.
                            </p>
                            <label className="flex items-start gap-2 text-[12px] text-navy">
                              <input type="checkbox" name="sendEmail" defaultChecked className="mt-0.5" />
                              <span className="break-all">Email it to {c.attendeeEmail}</span>
                            </label>
                            <label className="block text-[12px] font-semibold text-navy">
                              Reason
                              <textarea
                                name="reason"
                                required
                                maxLength={REGENERATE_REASON_MAX}
                                rows={2}
                                placeholder="e.g. Attendee never received it"
                                className="mt-1 w-full rounded-md border border-border bg-white px-3 py-2 text-[13px] font-normal"
                              />
                            </label>
                            <button
                              type="submit"
                              className="rounded-md bg-navy px-3 py-1.5 text-[12px] font-semibold text-white hover:opacity-90"
                            >
                              {c.certPdfUrl ? "Regenerate PDF" : "Generate PDF"}
                            </button>
                          </form>
                        </details>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      {truncated ? (
        <p className="mt-2 text-[11px] text-text-muted">
          Showing the newest {LIMIT}. Search by full email or certificate ID to narrow it down.
        </p>
      ) : null}
    </div>
  );
}
