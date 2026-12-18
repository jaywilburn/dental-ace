import Link from "next/link";
import type { AttentionChip, AttentionSeverity } from "@/lib/admin/attention-rules";

/*
  The "Needs attention" list shared by the admin dashboard and the Verify
  overview: one row per item with a severity label, a sentence, one action
  and, when several records are involved, an expandable list of chips.
  Native <details>, so it expands with no client JS; the action link inside
  the summary still navigates. Styles: app/portal-ui.css (.finding-*).
*/

export type AttentionRow = {
  key: string;
  severity: AttentionSeverity;
  title: string;
  detail?: string;
  href: string;
  actionLabel: string;
  chips?: AttentionChip[];
};

const ROW_DELAY_MS = 250;
const ROW_STAGGER_MS = 45;

function Chevron() {
  return (
    <span className="finding-chevron" aria-hidden="true">
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        <polyline points="9 18 15 12 9 6" />
      </svg>
    </span>
  );
}

function RowContent({ item }: { item: AttentionRow }) {
  return (
    <>
      <span className={`severity-badge sev-${item.severity}`}>
        <span className="severity-diamond" />
        {item.severity}
      </span>
      <span className="finding-copy">
        <span className="finding-title">{item.title}</span>
        {item.detail ? <span className="finding-desc">{item.detail}</span> : null}
      </span>
      <Link href={item.href} className={`action-btn btn-${item.severity}`}>
        {item.actionLabel}
      </Link>
      <Chevron />
    </>
  );
}

function Finding({ item, index, animate }: { item: AttentionRow; index: number; animate: boolean }) {
  const style = animate
    ? { animationDelay: `${ROW_DELAY_MS + index * ROW_STAGGER_MS}ms` }
    : { opacity: 1, transform: "none", animation: "none" };
  if (item.chips?.length) {
    return (
      <details className="finding-item" style={style}>
        <summary className="finding-row is-expandable">
          <RowContent item={item} />
        </summary>
        <div className="finding-details">
          <ul className="company-chip-list">
            {item.chips.map((c) => (
              <li key={c.key}>
                <Link href={c.href} className="company-chip">
                  {c.label} <span className="company-chip-meta">{c.meta}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </details>
    );
  }
  return (
    <div className="finding-item" style={style}>
      <div className="finding-row">
        <RowContent item={item} />
      </div>
    </div>
  );
}

export function AttentionList({
  items,
  empty,
  animate = true,
}: {
  items: AttentionRow[];
  /** Shown when nothing needs attention. */
  empty: React.ReactNode;
  /** Staggered row entrance (dashboards); off for lists inside tabs. */
  animate?: boolean;
}) {
  if (items.length === 0) return <p className="empty-state">{empty}</p>;
  return (
    <div className="finding-list">
      {items.map((item, i) => (
        <Finding key={item.key} item={item} index={i} animate={animate} />
      ))}
    </div>
  );
}
