import Link from "next/link";
import type { NextStep, StepIcon } from "@/lib/protrack/next-steps-rules";

/*
  "Your next steps" checklist on the ProTrack dashboard. Steps come from
  lib/protrack/next-steps-rules.ts; styles from app/portal-ui.css (.step-*).
*/

const ICON_PATHS: Record<StepIcon, React.ReactNode> = {
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <polyline points="12 7 12 12 15 14" />
    </>
  ),
  alert: (
    <>
      <line x1="12" y1="8" x2="12" y2="12" />
      <line x1="12" y1="16" x2="12.01" y2="16" />
    </>
  ),
  file: (
    <>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
    </>
  ),
  star: <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />,
};

const TONE_CLASS = { teal: "ind-teal", warn: "ind-warn", muted: "ind-muted" } as const;
const BUTTON_CLASS = { teal: "action-btn btn-teal", warn: "action-btn btn-warn", muted: "action-btn" } as const;

export function NextStepsList({ steps }: { steps: NextStep[] }) {
  return (
    <ul className="step-list">
      {steps.map((s, i) => (
        <li key={s.key} className="step-item" style={{ animationDelay: `${180 + i * 50}ms` }}>
          <div className="step-row">
            <span className={`step-indicator ${TONE_CLASS[s.tone]}`} aria-hidden="true">
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                {ICON_PATHS[s.icon]}
              </svg>
            </span>
            <span className="step-copy">
              <span className="step-title">{s.title}</span>
              {s.detail ? <span className="step-desc">{s.detail}</span> : null}
            </span>
            <Link href={s.href} className={BUTTON_CLASS[s.tone]}>
              {s.actionLabel}
            </Link>
          </div>
        </li>
      ))}
    </ul>
  );
}
