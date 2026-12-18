import Link from "next/link";
import { Prisma } from "@prisma/client";
import { ConsolePageHeader as PageHeader } from "@/components/console/console-shell";
import { EntitlementBadges } from "@/components/admin/entitlement-badges";
import { Button, FormActions } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel, FieldRow } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select-field";
import { requireStaff } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { createUserAccount } from "@/lib/admin/users";

const PAGE_SIZE = 25;

const FILTERS: { key: string; label: string; where: Prisma.UserWhereInput }[] = [
  { key: "all", label: "All", where: {} },
  { key: "staff", label: "Staff", where: { staffRole: { in: ["REVIEWER", "ADMIN"] } } },
  { key: "dentalace", label: "DentalACE", where: { companyId: { not: null } } },
  { key: "pro", label: "ProTrack Pro", where: { protrackTier: "PRO" } },
  { key: "verify", label: "Verify", where: { verifyAccess: true } },
  { key: "suspended", label: "Suspended", where: { disabledAt: { not: null } } },
  { key: "unverified", label: "Unverified", where: { emailVerifiedAt: null } },
];

const OK_MESSAGES: Record<string, string> = {
  created: "Account created and a set-password invite was sent.",
  deleted: "Account deleted.",
};

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string; filter?: string; ok?: string; error?: string }>;
}) {
  await requireStaff("ADMIN");
  const { q, page, filter, ok, error } = await searchParams;
  const pageNum = Math.max(1, Number(page ?? "1") || 1);
  const query = (q ?? "").trim();
  const activeFilter = FILTERS.find((f) => f.key === filter) ?? FILTERS[0];

  const where: Prisma.UserWhereInput = {
    ...activeFilter.where,
    ...(query
      ? {
          OR: [
            { email: { contains: query, mode: "insensitive" } },
            { firstName: { contains: query, mode: "insensitive" } },
            { lastName: { contains: query, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [total, users] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (pageNum - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true, email: true, firstName: true, lastName: true,
        staffRole: true, companyId: true, protrackTier: true, verifyAccess: true,
        emailVerifiedAt: true, disabledAt: true, createdAt: true,
      },
    }),
  ]);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const pageHref = (next: Record<string, string | undefined>) => {
    const sp = new URLSearchParams();
    if (query) sp.set("q", query);
    if (activeFilter.key !== "all") sp.set("filter", activeFilter.key);
    for (const [k, v] of Object.entries(next)) {
      if (v === undefined) sp.delete(k);
      else sp.set(k, v);
    }
    return `/admin/users?${sp.toString()}`;
  };

  return (
    <div className="page-wide">
      <PageHeader title="Users" subtitle={`${total} account${total === 1 ? "" : "s"}`} />

      {ok ? (
        <p className="banner" role="status">
          {OK_MESSAGES[ok] ?? "Done."}
        </p>
      ) : null}
      {error ? (
        <p className="banner banner-error" role="alert">
          {error}
        </p>
      ) : null}

      <form action="/admin/users" method="get" style={{ marginBottom: 14, maxWidth: 380 }}>
        {activeFilter.key !== "all" ? <input type="hidden" name="filter" value={activeFilter.key} /> : null}
        <label className="field-label">
          <span className="sr-only">Search name or email</span>
          <input type="search" name="q" defaultValue={query} placeholder="Search name or email" style={{ marginTop: 0 }} />
        </label>
      </form>

      <nav className="filter-chips" aria-label="Filter accounts">
        {FILTERS.map((f) => {
          const sp = new URLSearchParams();
          if (query) sp.set("q", query);
          if (f.key !== "all") sp.set("filter", f.key);
          const active = f.key === activeFilter.key;
          return (
            <Link
              key={f.key}
              href={`/admin/users${sp.toString() ? `?${sp.toString()}` : ""}`}
              className={active ? "filter-chip active" : "filter-chip"}
              aria-current={active ? "page" : undefined}
            >
              {f.label}
            </Link>
          );
        })}
      </nav>

      <section className="panel" style={{ padding: 0, overflow: "hidden" }}>
        {users.length === 0 ? (
          <p className="empty-state" style={{ padding: "24px" }}>No accounts found.</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Access</th>
                  <th>Status</th>
                  <th className="num">Created</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="company-name">
                      <Link href={`/admin/users/${u.id}`} className="text-link">
                        {[u.firstName, u.lastName].filter(Boolean).join(" ") || "No name"}
                      </Link>
                    </td>
                    <td>{u.email}</td>
                    <td>
                      <EntitlementBadges user={u} />
                    </td>
                    <td>
                      {u.disabledAt ? (
                        <span className="tag tag-critical">Suspended</span>
                      ) : u.emailVerifiedAt ? (
                        <span className="tag tag-medium">Verified</span>
                      ) : (
                        <span className="tag tag-high">Unverified</span>
                      )}
                    </td>
                    <td className="num">
                      {u.createdAt.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                    </td>
                  </tr>
                ))}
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
              <Link className="btn" href={pageHref({ page: String(pageNum - 1) })}>
                Previous
              </Link>
            ) : null}
            {pageNum < totalPages ? (
              <Link className="btn" href={pageHref({ page: String(pageNum + 1) })}>
                Next
              </Link>
            ) : null}
          </div>
        </div>
      ) : null}

      <section className="panel" aria-labelledby="create-account-heading" style={{ marginTop: 18 }}>
        <h2 className="panel-heading" id="create-account-heading">Create account</h2>
        <form action={createUserAccount}>
          <FieldGroup>
            <FieldRow>
              <Field>
                <FieldLabel htmlFor="create-firstName" required>
                  First name
                </FieldLabel>
                <Input id="create-firstName" name="firstName" required />
              </Field>
              <Field>
                <FieldLabel htmlFor="create-lastName" required>
                  Last name
                </FieldLabel>
                <Input id="create-lastName" name="lastName" required />
              </Field>
            </FieldRow>
            <FieldRow>
              <Field>
                <FieldLabel htmlFor="create-email" required>
                  Email
                </FieldLabel>
                <Input id="create-email" name="email" type="email" required />
              </Field>
              <Field>
                <FieldLabel htmlFor="create-staffRole">Staff role</FieldLabel>
                <SelectField
                  id="create-staffRole"
                  name="staffRole"
                  defaultValue="NONE"
                  options={[
                    { value: "NONE", label: "No staff role (regular account)" },
                    { value: "REVIEWER", label: "Reviewer" },
                    { value: "ADMIN", label: "Admin" },
                  ]}
                />
              </Field>
            </FieldRow>
            <FormActions divider={false}>
              <Button type="submit">Create and send set-password invite</Button>
            </FormActions>
          </FieldGroup>
        </form>
      </section>
    </div>
  );
}
