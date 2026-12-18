import type { LiveApproval } from "@/lib/reviewer/committee";
import { REQUIRED_APPROVALS, type Tally } from "@/lib/reviewer/committee-rules";

/*
  Committee approval tally for a PENDING course application or event: how many
  of the REQUIRED_APPROVALS committee approvals are in, who gave them, and
  their notes. Shown to every staff viewer; admins see it read-only because
  they do not vote.
*/

const fmt = (d: Date) =>
  d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

export function CommitteePanel({
  approvals,
  tally,
  viewerCanVote,
}: {
  approvals: LiveApproval[];
  tally: Tally;
  viewerCanVote: boolean;
}) {
  return (
    <section className="panel">
      <div className="panel-heading-row">
        <h2 className="panel-heading">Committee approvals</h2>
        <span className="vote-ratio">
          {tally.count} / {REQUIRED_APPROVALS}
        </span>
      </div>
      <div className="vote-track" aria-hidden>
        {Array.from({ length: REQUIRED_APPROVALS }, (_, i) => (
          <span key={i} className={i < tally.count ? "vote-seg is-in" : "vote-seg"} />
        ))}
      </div>
      {approvals.length === 0 ? (
        <p className="empty-state" style={{ padding: "4px 0" }}>No committee approvals yet.</p>
      ) : (
        <ul className="vote-list">
          {approvals.map((a) => (
            <li key={a.reviewerId}>
              <p className="vote-who">
                <span className="tag-approved">Approved</span>
                <span className="cell-strong">{a.reviewerName ?? a.reviewerEmail}</span>
                <span className="panel-note">{fmt(a.createdAt)}</span>
              </p>
              {a.notes ? <p className="vote-notes">{a.notes}</p> : null}
            </li>
          ))}
        </ul>
      )}
      <p className="field-hint" style={{ marginTop: 12 }}>
        {viewerCanVote
          ? `Accredited once ${REQUIRED_APPROVALS} committee members approve. One rejection decides and clears the approvals.`
          : `Admins oversee the review but do not vote. Accredited once ${REQUIRED_APPROVALS} committee members approve; one rejection decides.`}
      </p>
    </section>
  );
}

/** Banner text for the committee-related `?error=` codes the actions redirect with. */
export function committeeErrorMessage(error: string | undefined): string | null {
  switch (error) {
    case "committee_only":
      return "Only committee reviewers can approve or reject. Admins see the tally but do not vote.";
    case "already_voted":
      return "You have already approved this. It needs approvals from other committee members.";
    case "already_decided":
      return "This was decided by another reviewer while you were looking at it.";
    default:
      return null;
  }
}

export function CommitteeNotice({ error }: { error: string | undefined }) {
  const msg = committeeErrorMessage(error);
  if (!msg) return null;
  return (
    <p role="status" className="banner banner-warn" style={{ marginBottom: 0 }}>
      {msg}
    </p>
  );
}

/** Label for the Approve button given the viewer's tally. */
export function approveLabel(tally: Tally, noun: "course" | "event"): string {
  if (tally.willFinalize) return `Approve and accredit ${noun} (vote ${REQUIRED_APPROVALS} of ${REQUIRED_APPROVALS})`;
  return `Approve (vote ${tally.count + 1} of ${REQUIRED_APPROVALS})`;
}
