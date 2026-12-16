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
    <section className="rounded-lg border border-border bg-white p-4">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h2 className="text-[13px] font-semibold text-navy">Committee approvals</h2>
        <span className="text-[12px] font-semibold tabular-nums text-navy">
          {tally.count} of {REQUIRED_APPROVALS}
        </span>
      </div>
      <div className="mb-3 flex gap-1" aria-hidden>
        {Array.from({ length: REQUIRED_APPROVALS }, (_, i) => (
          <span
            key={i}
            className={`h-1.5 flex-1 rounded-full ${i < tally.count ? "bg-emerald-500" : "bg-border"}`}
          />
        ))}
      </div>
      {approvals.length === 0 ? (
        <p className="text-[12px] text-text-muted">No committee approvals yet.</p>
      ) : (
        <ul className="space-y-2">
          {approvals.map((a) => (
            <li key={a.reviewerId} className="text-[12px]">
              <p className="font-semibold text-navy">
                ✓ {a.reviewerName ?? a.reviewerEmail}
                <span className="ml-1.5 font-normal text-text-muted">{fmt(a.createdAt)}</span>
              </p>
              {a.notes ? (
                <p className="whitespace-pre-line text-pretty text-text-mid">{a.notes}</p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-pretty text-[11px] text-text-muted">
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
    <p
      role="status"
      className="rounded-md border border-orange-300 bg-orange-50 p-2 text-[12px] text-orange-800"
    >
      {msg}
    </p>
  );
}

/** Label for the Approve button given the viewer's tally. */
export function approveLabel(tally: Tally, noun: "course" | "event"): string {
  if (tally.willFinalize) return `✓ Approve and accredit ${noun} (vote ${REQUIRED_APPROVALS} of ${REQUIRED_APPROVALS})`;
  return `✓ Approve (vote ${tally.count + 1} of ${REQUIRED_APPROVALS})`;
}
