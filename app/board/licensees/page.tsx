import Link from "next/link";
import { Prisma, ComplianceStatus, LicenseType } from "@prisma/client";
import { ConsolePageHeader } from "@/components/console/console-shell";
import { ComplianceStatusPill } from "@/components/board/status-pills";
import { requireBoard } from "@/lib/board/scope";
import { prisma } from "@/lib/prisma";
import { computeLicenseeComplianceBatch } from "@/lib/board/licensee/compliance";
import { licenseTypeShort } from "@/lib/protrack/reference";

/*
  /board/licensees: every licensee in the board's state.

  Filters (all via querystring so they survive bookmarking):
    ?type=ALL|DDS_DMD|RDH|DA
    ?status=ALL|COMPLIANT|IN_PROGRESS|DEFICIENT|NO_UPLOAD
    ?q=<free text, matches license number / first name / last name / email>
    ?page=<1-based>

  Compliance is computed per page-view: we filter the SQL set down with the
  cheap criteria first (type, state, search), then load + classify those rows
  in memory. For seed/state sizes (≤ a few hundred per state) this is fine.
  When a state grows past ~1k licensees, materialize a `licensee_compliance`
  snapshot column and filter by that instead.
*/

const PAGE_SIZE = 25;

const TYPE_FILTERS: Array<{ value: string; label: string }> = [
  { value: "ALL", label: "All types" },
  { value: LicenseType.DDS_DMD, label: "Dentist (DDS)" },
  { value: LicenseType.RDH, label: "Hygienist (RDH)" },
  { value: LicenseType.DA, label: "Assistant (DA)" },
];

const STATUS_FILTERS: Array<{ value: string; label: string }> = [
  { value: "ALL", label: "All statuses" },
  { value: ComplianceStatus.COMPLIANT, label: "Compliant" },
  { value: ComplianceStatus.IN_PROGRESS, label: "In progress" },
  { value: ComplianceStatus.DEFICIENT, label: "Deficient" },
  { value: ComplianceStatus.NO_UPLOAD, label: "No upload" },
];

function isLicenseType(value: string | undefined): value is LicenseType {
  return (
    value === LicenseType.DDS_DMD ||
    value === LicenseType.RDH ||
    value === LicenseType.DA
  );
}

function isComplianceStatus(value: string | undefined): value is ComplianceStatus {
  return (
    value === ComplianceStatus.COMPLIANT ||
    value === ComplianceStatus.IN_PROGRESS ||
    value === ComplianceStatus.DEFICIENT ||
    value === ComplianceStatus.NO_UPLOAD
  );
}

function buildQuery(
  current: { type: string; status: string; q: string; page: number },
  patch: Partial<{ type: string; status: string; q: string; page: number }>,
): string {
  const next = { ...current, ...patch };
  const params = new URLSearchParams();
  if (next.type !== "ALL") params.set("type", next.type);
  if (next.status !== "ALL") params.set("status", next.status);
  if (next.q) params.set("q", next.q);
  if (next.page > 1) params.set("page", String(next.page));
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

export default async function LicenseesPage({
  searchParams,
}: {
  searchParams: Promise<{
    type?: string;
    status?: string;
    q?: string;
    page?: string;
  }>;
}) {
  const { board } = await requireBoard();
  const sp = await searchParams;

  const typeParam = (sp.type ?? "ALL").toUpperCase();
  const statusParam = (sp.status ?? "ALL").toUpperCase();
  const q = (sp.q ?? "").trim();
  const pageRaw = Number.parseInt(sp.page ?? "1", 10);
  const requestedPage = Number.isFinite(pageRaw) && pageRaw > 0 ? pageRaw : 1;

  const typeFilter = isLicenseType(typeParam) ? typeParam : null;
  const statusFilter = isComplianceStatus(statusParam) ? statusParam : null;

  const searchClause: Prisma.UserLicenseWhereInput | undefined =
    q.length > 0
      ? {
          OR: [
            { licenseNumber: { contains: q, mode: "insensitive" } },
            { user: { firstName: { contains: q, mode: "insensitive" } } },
            { user: { lastName: { contains: q, mode: "insensitive" } } },
            { user: { email: { contains: q, mode: "insensitive" } } },
          ],
        }
      : undefined;

  const baseWhere: Prisma.UserLicenseWhereInput = {
    state: board.state,
    ...(typeFilter ? { licenseType: typeFilter } : {}),
    ...(searchClause ?? {}),
  };

  // Pull the entire eligible set, classify, then filter+paginate in memory.
  // Cheap enough at current scale (TX seed ≤ 500 rows / state); revisit when
  // a single state passes ~1k rows.
  const allLicenses = await prisma.userLicense.findMany({
    where: baseWhere,
    orderBy: [{ user: { lastName: "asc" } }, { user: { firstName: "asc" } }],
    select: {
      id: true,
      licenseeId: true,
      licenseType: true,
      licenseNumber: true,
      renewalDate: true,
      user: {
        select: { firstName: true, lastName: true, email: true },
      },
    },
  });

  const totalInState = await prisma.userLicense.count({
    where: { state: board.state },
  });

  const enriched = await computeLicenseeComplianceBatch(
    board.state,
    allLicenses,
  );

  const filteredByStatus = statusFilter
    ? enriched.filter((r) => r.complianceStatus === statusFilter)
    : enriched;

  const totalFiltered = filteredByStatus.length;
  const totalPages = Math.max(1, Math.ceil(totalFiltered / PAGE_SIZE));
  const page = Math.min(requestedPage, totalPages);
  const start = (page - 1) * PAGE_SIZE;
  const rows = filteredByStatus.slice(start, start + PAGE_SIZE);

  const currentParams = {
    type: typeFilter ?? "ALL",
    status: statusFilter ?? "ALL",
    q,
    page,
  };

  // Counts per status within the current type + search, for the chips.
  const statusCount = new Map<string, number>([["ALL", enriched.length]]);
  for (const r of enriched) statusCount.set(r.complianceStatus, (statusCount.get(r.complianceStatus) ?? 0) + 1);

  return (
    <div className="page-wide">
      <ConsolePageHeader
        title="Licensees"
        subtitle={`${totalInState} licensee${totalInState === 1 ? "" : "s"} in your state. Search, filter, and open anyone for their full CE record.`}
      />

      <form method="get" style={{ marginBottom: 14, display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", maxWidth: 560 }}>
        <label className="field-label" style={{ flex: "1 1 280px" }}>
          <span className="sr-only">Search licensees</span>
          <input type="search" name="q" defaultValue={q} placeholder="License number, name or email" style={{ marginTop: 0 }} />
        </label>
        {typeFilter ? <input type="hidden" name="type" value={typeFilter} /> : null}
        {statusFilter ? <input type="hidden" name="status" value={statusFilter} /> : null}
        <button type="submit" className="btn btn-primary">
          Search
        </button>
        {q ? (
          <Link href={`/board/licensees${buildQuery(currentParams, { q: "", page: 1 })}`} className="btn">
            Clear
          </Link>
        ) : null}
      </form>

      <nav className="filter-chips" aria-label="Filter by license type" style={{ marginBottom: 8 }}>
        {TYPE_FILTERS.map((f) => {
          const active = (typeFilter ?? "ALL") === f.value;
          return (
            <Link
              key={f.value}
              href={`/board/licensees${buildQuery(currentParams, { type: f.value, page: 1 })}`}
              className={active ? "filter-chip active" : "filter-chip"}
              aria-current={active ? "page" : undefined}
            >
              {f.label}
            </Link>
          );
        })}
      </nav>
      <nav className="filter-chips" aria-label="Filter by compliance status">
        {STATUS_FILTERS.map((f) => {
          const active = (statusFilter ?? "ALL") === f.value;
          return (
            <Link
              key={f.value}
              href={`/board/licensees${buildQuery(currentParams, { status: f.value, page: 1 })}`}
              className={active ? "filter-chip active" : "filter-chip"}
              aria-current={active ? "page" : undefined}
            >
              {f.label}
              <span className="filter-chip-count">{statusCount.get(f.value) ?? 0}</span>
            </Link>
          );
        })}
      </nav>

      <section className="panel" style={{ padding: 0, overflow: "hidden" }}>
        {rows.length === 0 ? (
          <p className="empty-state" style={{ padding: 24 }}>
            {q || typeFilter || statusFilter
              ? "No licensees match. Try clearing a filter or broadening your search."
              : "No licensees in your state yet."}
          </p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>License</th>
                  <th>Name</th>
                  <th>Type</th>
                  <th className="num">CE hours</th>
                  <th>Status</th>
                  <th>Renewal</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const name = r.firstName ? `${r.firstName} ${r.lastName ?? ""}`.trim() : r.email;
                  const href = `/board/licensees/${encodeURIComponent(r.licenseNumber)}`;
                  return (
                    <tr key={r.userLicenseId}>
                      <td className="batch-code">
                        <Link href={href}>{r.licenseNumber}</Link>
                      </td>
                      <td className="company-name">
                        <Link href={href}>{name}</Link>
                      </td>
                      <td>{licenseTypeShort(r.licenseType)}</td>
                      <td className="num">
                        {r.ceHoursCompleted.toFixed(1)} of {r.ceHoursRequired.toFixed(1)}
                      </td>
                      <td>
                        <ComplianceStatusPill status={r.complianceStatus} />
                      </td>
                      <td>{r.renewalDate.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</td>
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
            Showing {start + 1} to {Math.min(start + PAGE_SIZE, totalFiltered)} of {totalFiltered}
          </span>
          <div className="row-actions">
            {page > 1 ? (
              <Link href={`/board/licensees${buildQuery(currentParams, { page: page - 1 })}`} className="btn">
                Previous
              </Link>
            ) : null}
            {page < totalPages ? (
              <Link href={`/board/licensees${buildQuery(currentParams, { page: page + 1 })}`} className="btn">
                Next
              </Link>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
