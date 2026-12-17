import { ConsolePageHeader as PageHeader } from "@/components/console/console-shell";
import { requireStaff } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { roleLabelFor } from "@/lib/auth/access-requests";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { approveAction, denyAction } from "./actions";

export default async function AdminAccessRequestsPage({
  searchParams,
}: {
  searchParams: Promise<{ done?: string; error?: string }>;
}) {
  await requireStaff("ADMIN");
  const { done, error } = await searchParams;

  const requests = await prisma.accessRequest.findMany({
    where: { status: "PENDING" },
    orderBy: { createdAt: "asc" },
    include: { user: { select: { email: true, firstName: true, lastName: true } } },
  });

  const fmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });

  return (
    <div className="page-wide">
      <PageHeader
        title="Access Requests"
        subtitle={`${requests.length} pending`}
      />

      {done === "approved" ? (
        <p className="banner banner-ok" role="status">
          Request approved.
        </p>
      ) : done === "denied" ? (
        <p className="banner" role="status">
          Request denied.
        </p>
      ) : null}

      {error ? (
        <p className="banner banner-error" role="alert">
          {error}
        </p>
      ) : null}

      <section className="panel" aria-labelledby="requests-heading">
        <div className="panel-heading-row">
          <div className="panel-heading-wrap">
            <h2 className="panel-heading" id="requests-heading">Pending requests</h2>
            <span className="section-count">{requests.length}</span>
          </div>
          <span className="panel-note">Oldest first</span>
        </div>

        {requests.length === 0 ? (
          <p className="empty-state">No pending access requests.</p>
        ) : (
          <ul className="row-list">
            {requests.map((r) => {
              const name =
                [r.user.firstName, r.user.lastName].filter(Boolean).join(" ") || r.user.email;

              return (
                <li key={r.id} className="row-item">
                  <div className="row-main">
                    <div style={{ minWidth: 0 }}>
                      <p className="row-title">{name}</p>
                      <p className="row-meta">{r.user.email}</p>
                    </div>
                    <div className="row-actions">
                      <span className="tag tag-medium">{roleLabelFor(r.kind)}</span>
                      <span className="row-meta">Requested {fmt.format(r.createdAt)}</span>
                    </div>
                  </div>

                  <dl className="fact-grid" style={{ marginTop: 12 }}>
                    <div>
                      <dt>Organization</dt>
                      <dd>{r.label}</dd>
                    </div>
                    {r.note ? (
                      <div style={{ gridColumn: "1 / -1" }}>
                        <dt>Note</dt>
                        <dd style={{ fontWeight: 400, whiteSpace: "pre-line" }}>{r.note}</dd>
                      </div>
                    ) : null}
                  </dl>

                  <div className="row-actions" style={{ marginTop: 14 }}>
                    <form action={approveAction}>
                      <input type="hidden" name="id" value={r.id} />
                      <Button type="submit" size="sm" variant="approve">
                        Approve
                      </Button>
                    </form>

                    <form action={denyAction} className="row-actions">
                      <input type="hidden" name="id" value={r.id} />
                      <Input
                        compact
                        type="text"
                        id={`${r.id}-reason`}
                        name="reason"
                        placeholder="Reason (optional)"
                        aria-label={`Reason for denying ${name} (optional)`}
                        style={{ width: 260 }}
                      />
                      <Button type="submit" variant="critical" size="sm">
                        Deny
                      </Button>
                    </form>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
