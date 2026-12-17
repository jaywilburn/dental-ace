import Link from "next/link";
import { ConsolePageHeader as PageHeader } from "@/components/console/console-shell";
import { SelectField } from "@/components/ui/select-field";
import { requireStaff } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { COURSE_FORMATS } from "@/lib/forms/application/schemas";
import type { Prisma } from "@prisma/client";
import { liveApproverIds } from "@/lib/reviewer/committee";
import { REQUIRED_APPROVALS, canVote } from "@/lib/reviewer/committee-rules";
import { splitByVote, waitLabel } from "@/lib/reviewer/queue-rules";

/*
  Reviewer queue (Juice review-queue direction). PENDING applications and
  events across all companies, with a company search, delivery-format filter
  and oldest/newest sort. A committee member's to-do list leads: items they
  have not voted on yet, then the ones they already approved (each stays here
  until the third approval accredits it or a rejection decides it). Admins
  never vote, so they see one pending list. Inline event-scoped session
  applications are reviewed as part of their event, never on their own.
*/

type PendingApp = Prisma.CourseApplicationGetPayload<{ include: { company: { select: { name: true } } } }>;

function Approvals({ approvers, viewerId }: { approvers: string[] | undefined; viewerId: string }) {
  const count = approvers?.length ?? 0;
  return (
    <span className="approval-cell">
      <span className="vote-ratio">
        {count} / {REQUIRED_APPROVALS}
      </span>
      {approvers?.includes(viewerId) ? <span className="tag-approved">You approved</span> : null}
    </span>
  );
}

function Waiting({ submitted, now }: { submitted: Date; now: Date }) {
  const { text, aging } = waitLabel(submitted, now);
  const date = submitted.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  return (
    <span className={aging ? "waiting-text aging" : "waiting-text"} title={`Submitted ${date}`}>
      {text}
    </span>
  );
}

function hours(value: Prisma.Decimal | null): string {
  return value ? `${Number(value).toFixed(1)} hrs` : "Not set";
}

function ApplicationTable({
  apps,
  approvers,
  viewerId,
  now,
}: {
  apps: PendingApp[];
  approvers: Map<string, string[]>;
  viewerId: string;
  now: Date;
}) {
  return (
    <div className="table-scroll">
      <table className="data-table wide">
        <thead>
          <tr>
            <th>Company</th>
            <th>Course title</th>
            <th>Format</th>
            <th className="num">CE hours</th>
            <th>Submitted</th>
            <th>Approvals</th>
            <th className="action-col">Action</th>
          </tr>
        </thead>
        <tbody>
          {apps.map((app) => (
            <tr key={app.id}>
              <td className="cell-strong">{app.company.name}</td>
              <td>
                <span className="cell-course">{app.courseTitle ?? "Untitled course"}</span>
              </td>
              <td>{app.deliveryMethod ? <span className="format-pill">{app.deliveryMethod}</span> : "Not set"}</td>
              <td className="num">{hours(app.ceHours)}</td>
              <td>
                <Waiting submitted={app.submittedAt ?? app.createdAt} now={now} />
              </td>
              <td>
                <Approvals approvers={approvers.get(app.id)} viewerId={viewerId} />
              </td>
              <td className="action-col">
                <Link href={`/reviewer/${app.id}`} className="open-btn">
                  Open
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function ReviewerQueuePage({
  searchParams,
}: {
  searchParams: Promise<{
    just?: string;
    count?: string;
    q?: string;
    format?: string;
    sort?: string;
  }>;
}) {
  const viewer = await requireStaff("REVIEWER");
  const { just, count, q, format, sort } = await searchParams;

  const query = (q ?? "").trim();
  const formatFilter = format && (COURSE_FORMATS as readonly string[]).includes(format) ? format : "";
  const sortNewest = sort === "newest";
  const filtered = Boolean(query || formatFilter);
  const companyFilter = query ? { company: { name: { contains: query, mode: "insensitive" as const } } } : {};

  const [pending, pendingEvents] = await Promise.all([
    prisma.courseApplication.findMany({
      where: {
        status: "PENDING",
        eventId: null,
        ...companyFilter,
        ...(formatFilter ? { deliveryMethod: formatFilter } : {}),
      },
      orderBy: [{ submittedAt: sortNewest ? "desc" : "asc" }],
      include: { company: { select: { name: true } } },
      take: 100,
    }),
    // Events run through the same committee vote (separate table; the columns differ).
    // The format filter applies to course applications only.
    prisma.event.findMany({
      where: { status: "PENDING", ...companyFilter },
      orderBy: { submittedAt: sortNewest ? "desc" : "asc" },
      include: { company: { select: { name: true } }, _count: { select: { sessions: true } } },
      take: 100,
    }),
  ]);

  const [appApprovers, eventApprovers] = await Promise.all([
    liveApproverIds("application", pending.map((a) => a.id)),
    liveApproverIds("event", pendingEvents.map((e) => e.id)),
  ]);
  const votedCount = Number.parseInt(count ?? "", 10);
  const now = new Date();
  const voter = canVote(viewer);
  const { waiting, approved } = voter
    ? splitByVote(pending, appApprovers, viewer.id)
    : { waiting: pending, approved: [] as PendingApp[] };

  const subtitle = `${pending.length} ${pending.length === 1 ? "application" : "applications"}${
    pendingEvents.length > 0 ? ` and ${pendingEvents.length} ${pendingEvents.length === 1 ? "event" : "events"}` : ""
  } pending`;

  return (
    <div className="page-wide">
      <PageHeader title="Review Queue" subtitle={subtitle} />

      {just === "approved" ? (
        <div className="banner banner-ok">
          Third committee approval recorded. The item is accredited: its ID was generated, the assets were
          uploaded and the approval email was sent.
        </div>
      ) : null}
      {just === "voted" ? (
        <div className="banner banner-ok">
          Your approval is recorded
          {Number.isFinite(votedCount) ? ` (${votedCount} of ${REQUIRED_APPROVALS})` : ""}. It stays in the queue
          until {REQUIRED_APPROVALS} committee members approve.
        </div>
      ) : null}
      {just === "rejected" ? (
        <div className="banner">Rejected. The rejection email was sent to the company.</div>
      ) : null}

      <form method="get" className="filter-bar" role="search" aria-label="Filter the queue">
        <label className="filter-input-wrap">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <span className="sr-only">Company name</span>
          <input type="search" name="q" defaultValue={query} placeholder="Filter by company name" />
        </label>
        <SelectField
          name="format"
          defaultValue={formatFilter}
          size="sm"
          aria-label="Delivery format"
          options={[
            { value: "", label: "All formats" },
            ...COURSE_FORMATS.map((f) => ({ value: f, label: f })),
          ]}
        />
        <SelectField
          name="sort"
          defaultValue={sortNewest ? "newest" : "oldest"}
          size="sm"
          aria-label="Sort order"
          options={[
            { value: "oldest", label: "Oldest first" },
            { value: "newest", label: "Newest first" },
          ]}
        />
        <button type="submit" className="btn btn-primary">
          Apply
        </button>
        {filtered || sortNewest ? (
          <Link href="/reviewer" className="filter-reset-btn">
            Reset
          </Link>
        ) : null}
      </form>

      <section className="panel">
        <div className="panel-heading-row">
          <div className="panel-heading-wrap">
            <h2 className="panel-heading">{voter ? "Waiting for your vote" : "Pending applications"}</h2>
            <span className="section-count">{waiting.length}</span>
          </div>
          <span className="panel-note">Requires {REQUIRED_APPROVALS} reviewer approvals to accredit</span>
        </div>
        {waiting.length === 0 ? (
          <p className="empty-state">
            {filtered ? (
              "No applications match your filters."
            ) : voter ? (
              <>
                <strong>Nothing waiting for your vote.</strong> New applications show up here as soon as they
                are submitted.
              </>
            ) : (
              <strong>Nothing pending.</strong>
            )}
          </p>
        ) : (
          <ApplicationTable apps={waiting} approvers={appApprovers} viewerId={viewer.id} now={now} />
        )}
      </section>

      {approved.length > 0 ? (
        <section className="panel">
          <div className="panel-heading-row">
            <div className="panel-heading-wrap">
              <h2 className="panel-heading">You already approved</h2>
              <span className="section-count">{approved.length}</span>
            </div>
            <span className="panel-note">Awaiting remaining committee votes</span>
          </div>
          <ApplicationTable apps={approved} approvers={appApprovers} viewerId={viewer.id} now={now} />
        </section>
      ) : null}

      {pendingEvents.length > 0 ? (
        <section className="panel">
          <div className="panel-heading-row">
            <div className="panel-heading-wrap">
              <h2 className="panel-heading">Pending events</h2>
              <span className="section-count">{pendingEvents.length}</span>
            </div>
            <span className="panel-note">Multi-session events, voted on as one item</span>
          </div>
          <div className="table-scroll">
            <table className="data-table wide">
              <thead>
                <tr>
                  <th>Company</th>
                  <th>Event title</th>
                  <th className="num">Sessions</th>
                  <th className="num">Hours</th>
                  <th>Submitted</th>
                  <th>Approvals</th>
                  <th className="action-col">Action</th>
                </tr>
              </thead>
              <tbody>
                {pendingEvents.map((ev) => (
                  <tr key={ev.id}>
                    <td className="cell-strong">{ev.company.name}</td>
                    <td>
                      <span className="cell-course">{ev.name || "Untitled event"}</span>
                    </td>
                    <td className="num">
                      {ev._count.sessions} {ev._count.sessions === 1 ? "session" : "sessions"}
                    </td>
                    <td className="num">{hours(ev.totalHours)}</td>
                    <td>
                      <Waiting submitted={ev.submittedAt ?? ev.createdAt} now={now} />
                    </td>
                    <td>
                      <Approvals approvers={eventApprovers.get(ev.id)} viewerId={viewer.id} />
                    </td>
                    <td className="action-col">
                      <Link href={`/reviewer/events/${ev.id}`} className="open-btn">
                        Open
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  );
}
