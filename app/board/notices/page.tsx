import Link from "next/link";
import { NoticeType } from "@prisma/client";
import { ConsolePageHeader } from "@/components/console/console-shell";
import { requireBoard } from "@/lib/board/scope";
import { prisma } from "@/lib/prisma";

/*
  /board/notices: who still needs a notice (grouped by audit, linking to the
  send page), then a ledger of the most recent notices sent for this board's
  deficiencies. Automatic follow-ups (the daily job) and manual sends from
  /board/notices/send both land in the ledger.
*/

const TYPE_META: Record<NoticeType, { label: string; cls: string }> = {
  INITIAL: { label: "Initial", cls: "status-active" },
  FOLLOWUP_30D: { label: "30-day follow-up", cls: "status-review" },
  FINAL_7D: { label: "Final warning", cls: "status-critical" },
  RESOLVED_CONFIRMATION: { label: "Resolved", cls: "status-ok" },
  PROTRACK_INVITE: { label: "ProTrack invite", cls: "status-muted" },
};

const LEDGER_LIMIT = 200;

export default async function NoticesLedgerPage({
  searchParams,
}: {
  searchParams: Promise<{ sent?: string }>;
}) {
  const { board } = await requireBoard();
  const { sent } = await searchParams;
  const sentCount = sent ? Number(sent) : NaN;

  const [notices, waiting] = await Promise.all([
    prisma.noticeSent.findMany({
      where: { deficiency: { batch: { boardId: board.id } } },
      orderBy: { sentAt: "desc" },
      take: LEDGER_LIMIT,
      select: {
        id: true, noticeType: true, recipientEmail: true, sentAt: true,
        sentBy: { select: { firstName: true, lastName: true, email: true } },
        deficiency: {
          select: {
            batch: { select: { id: true, batchCode: true } },
            userLicense: { select: { licenseNumber: true, user: { select: { firstName: true, lastName: true } } } },
          },
        },
      },
    }),
    // Same rule as the send page: pending, no initial notice yet.
    prisma.deficiency.groupBy({
      by: ["batchId"],
      where: { status: "PENDING", batch: { boardId: board.id }, notices: { none: { noticeType: "INITIAL" } } },
      _count: { _all: true },
    }),
  ]);
  const waitingBatches = waiting.length
    ? await prisma.auditBatch.findMany({
        where: { id: { in: waiting.map((w) => w.batchId) }, boardId: board.id },
        orderBy: { createdAt: "desc" },
        select: { id: true, batchCode: true, name: true },
      })
    : [];
  const waitingCount = new Map(waiting.map((w) => [w.batchId, w._count._all]));

  return (
    <div className="page-wide">
      <ConsolePageHeader
        title="Notices"
        subtitle="Deficiency notices sent to licensees, manually or by the automatic follow-ups."
      />

      {Number.isFinite(sentCount) && sentCount > 0 ? (
        <p className="banner" role="status">
          Sent {sentCount} notice{sentCount === 1 ? "" : "s"}.
        </p>
      ) : null}

      {waitingBatches.length > 0 ? (
        <section className="panel" aria-labelledby="waiting-heading">
          <h2 className="panel-heading" id="waiting-heading">Waiting for a notice</h2>
          <ul className="row-list">
            {waitingBatches.map((b) => {
              const n = waitingCount.get(b.id) ?? 0;
              return (
                <li key={b.id} className="row-item">
                  <div className="row-main">
                    <div style={{ minWidth: 0 }}>
                      <p className="row-title">{b.name}</p>
                      <p className="row-meta">
                        <span className="mono">{b.batchCode}</span> · {n} {n === 1 ? "licensee has" : "licensees have"}{" "}
                        not been notified
                      </p>
                    </div>
                    <Link href={`/board/notices/send?batch=${b.id}`} className="btn btn-primary">
                      Send notices
                    </Link>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <section className="panel" aria-labelledby="ledger-heading" style={{ padding: 0, overflow: "hidden", marginTop: 18 }}>
        <div className="panel-heading-row" style={{ padding: "18px 24px 0" }}>
          <h2 className="panel-heading" id="ledger-heading">Sent notices</h2>
          {notices.length === LEDGER_LIMIT ? <span className="field-hint">Most recent {LEDGER_LIMIT}</span> : null}
        </div>
        {notices.length === 0 ? (
          <p className="empty-state" style={{ padding: "0 24px 24px" }}>
            No notices sent yet. They appear here after you send notices from an audit, or when automatic follow-ups
            go out.
          </p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Sent</th>
                  <th>Type</th>
                  <th>License</th>
                  <th>Recipient</th>
                  <th>Audit</th>
                  <th>Sent by</th>
                </tr>
              </thead>
              <tbody>
                {notices.map((n) => {
                  const meta = TYPE_META[n.noticeType];
                  const sentBy = n.sentBy
                    ? n.sentBy.firstName
                      ? `${n.sentBy.firstName} ${n.sentBy.lastName ?? ""}`.trim()
                      : n.sentBy.email
                    : "Sent automatically";
                  const lu = n.deficiency.userLicense;
                  const recipientName = lu.user.firstName
                    ? `${lu.user.firstName} ${lu.user.lastName ?? ""}`.trim()
                    : n.recipientEmail;
                  return (
                    <tr key={n.id}>
                      <td>
                        {n.sentAt.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                      </td>
                      <td>
                        <span className={`status-pill ${meta.cls}`}>{meta.label}</span>
                      </td>
                      <td className="batch-code">
                        <Link href={`/board/licensees/${encodeURIComponent(lu.licenseNumber)}`}>{lu.licenseNumber}</Link>
                      </td>
                      <td>
                        <span className="lead-name">{recipientName}</span>
                        <span className="lead-sub">{n.recipientEmail}</span>
                      </td>
                      <td className="batch-code">
                        <Link href={`/board/audits/${n.deficiency.batch.id}`}>{n.deficiency.batch.batchCode}</Link>
                      </td>
                      <td>{sentBy}</td>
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
