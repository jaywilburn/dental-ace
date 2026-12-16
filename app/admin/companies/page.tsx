import Link from "next/link";
import { ConsolePageHeader } from "@/components/console/console-shell";
import { requireStaff } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { loadMissingQuizCompanies } from "@/lib/admin/attention";
import { certBalanceState } from "@/lib/admin/company-tabs";

/*
  Provider companies, searchable by name and filterable by the problems the
  dashboard flags: no certificates left, at or under the alert level, or an
  active course missing its certificate quiz. The dashboard's "Needs
  attention" actions link straight to these filters.
*/

const PAGE_SIZE = 25;

const FILTERS = [
  { key: "all", label: "All" },
  { key: "zero", label: "No certificates" },
  { key: "low", label: "Low balance" },
  { key: "missing-quiz", label: "Missing a quiz" },
] as const;
type FilterKey = (typeof FILTERS)[number]["key"];

function isFilter(v: string | undefined): v is FilterKey {
  return FILTERS.some((f) => f.key === v);
}

export default async function AdminCompaniesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string; filter?: string }>;
}) {
  await requireStaff("ADMIN");
  const { q, page, filter: rawFilter } = await searchParams;
  const pageNum = Math.max(1, Number(page ?? "1") || 1);
  const query = (q ?? "").trim();
  const filter: FilterKey = isFilter(rawFilter) ? rawFilter : "all";

  const missingQuiz = await loadMissingQuizCompanies();
  const filterWhere: Record<FilterKey, Prisma.CompanyWhereInput> = {
    all: {},
    zero: { certBalance: { lte: 0 } },
    low: { certBalance: { lte: prisma.company.fields.certAlertThreshold } },
    "missing-quiz": { id: { in: missingQuiz.map((c) => c.id) } },
  };
  const nameWhere: Prisma.CompanyWhereInput = query ? { name: { contains: query, mode: "insensitive" } } : {};
  const where: Prisma.CompanyWhereInput = { AND: [nameWhere, filterWhere[filter]] };

  const [total, companies, ...counts] = await Promise.all([
    prisma.company.count({ where }),
    prisma.company.findMany({
      where,
      orderBy: { name: "asc" },
      skip: (pageNum - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true, name: true, contactEmail: true, applicationCredits: true,
        certBalance: true, certAlertThreshold: true, totalCertsIssued: true,
      },
    }),
    ...FILTERS.map((f) => prisma.company.count({ where: { AND: [nameWhere, filterWhere[f.key]] } })),
  ]);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const quizCount = new Map(missingQuiz.map((c) => [c.id, c.count]));

  function href(over: { filter?: FilterKey; page?: number }) {
    const sp = new URLSearchParams();
    if (query) sp.set("q", query);
    const f = over.filter ?? filter;
    if (f !== "all") sp.set("filter", f);
    if (over.page && over.page > 1) sp.set("page", String(over.page));
    const s = sp.toString();
    return s ? `/admin/companies?${s}` : "/admin/companies";
  }

  return (
    <div className="page-wide">
      <ConsolePageHeader title="Companies" subtitle={`${total} provider account${total === 1 ? "" : "s"}`} />

      <form action="/admin/companies" method="get" style={{ marginBottom: 14, maxWidth: 380 }}>
        {filter !== "all" ? <input type="hidden" name="filter" value={filter} /> : null}
        <label className="field-label">
          <span className="sr-only">Search company name</span>
          <input type="search" name="q" defaultValue={query} placeholder="Search company name" style={{ marginTop: 0 }} />
        </label>
      </form>

      <nav className="filter-chips" aria-label="Filter companies">
        {FILTERS.map((f, i) => (
          <Link
            key={f.key}
            href={href({ filter: f.key })}
            className={f.key === filter ? "filter-chip active" : "filter-chip"}
            aria-current={f.key === filter ? "page" : undefined}
          >
            {f.label}
            <span className="filter-chip-count">{counts[i]}</span>
          </Link>
        ))}
      </nav>

      <section className="panel" style={{ padding: 0, overflow: "hidden" }}>
        {companies.length === 0 ? (
          <p className="empty-state" style={{ padding: "24px" }}>No companies match.</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Company</th>
                  <th>Contact</th>
                  <th className="num">Application credits</th>
                  <th className="num">Certificates left</th>
                  <th className="num">Certificates issued</th>
                </tr>
              </thead>
              <tbody>
                {companies.map((c) => {
                  const state = certBalanceState(c.certBalance, c.certAlertThreshold);
                  const quiz = quizCount.get(c.id) ?? 0;
                  return (
                    <tr key={c.id}>
                      <td className="company-name">
                        <span style={{ display: "inline-flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
                          <Link href={`/admin/companies/${c.id}`} className="text-link">
                            {c.name}
                          </Link>
                          {quiz > 0 ? (
                            <span className="tag tag-high">
                              {quiz} missing a quiz
                            </span>
                          ) : null}
                        </span>
                      </td>
                      <td>{c.contactEmail ?? "Not provided"}</td>
                      <td className="num">{c.applicationCredits.toLocaleString("en-US")}</td>
                      <td className="num">
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                          {state === "empty" ? <span className="tag tag-critical">None left</span> : null}
                          {state === "low" ? <span className="tag tag-high">Low</span> : null}
                          {c.certBalance.toLocaleString("en-US")}
                        </span>
                      </td>
                      <td className="num">{c.totalCertsIssued.toLocaleString("en-US")}</td>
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
              <Link className="btn" href={href({ page: pageNum - 1 })}>
                Previous
              </Link>
            ) : null}
            {pageNum < totalPages ? (
              <Link className="btn" href={href({ page: pageNum + 1 })}>
                Next
              </Link>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
