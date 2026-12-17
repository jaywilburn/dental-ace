import { ConsolePageHeader as PageHeader } from "@/components/console/console-shell";
import { requireBoard } from "@/lib/board/scope";
import { updateBoardSettings } from "@/lib/board/settings/update";
import { parseStoredSettings } from "@/lib/board/settings/schema";
import { stateName } from "@/lib/protrack/reference";

/*
  /board/settings: editor for the board's identity + the cron toggles the
  daily handlers consume.

  Saved values flow into:
   - board.name / board.adminEmail / board.dailySummaryEmail (columns)
   - board.settings JSON, read by:
        verify-deficiency-check  — autoFollowup30d, autoFinal7d
        verify-board-summary     — dailySummaryEnabled
        notice composer          — deficiencyResponseDays (default deadline)
        audit form               — defaultSamplePercent (default sample)
        public /verify lookup    — publicLookupEnabled (per-board opt-out)
*/

export default async function BoardSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const { board } = await requireBoard();
  const settings = parseStoredSettings(board.settings);
  const { saved, error } = await searchParams;

  return (
    <div className="page-wide">
      <PageHeader
        title="Board settings"
        subtitle={`${stateName(board.state)} · audit defaults, notice timing, automation toggles.`}
      />

      {saved ? (
        <p className="banner banner-ok" role="status">
          Saved. Cron handlers pick up the new values on their next run.
        </p>
      ) : null}
      {error ? (
        <p className="banner banner-error" role="alert">
          {error}
        </p>
      ) : null}

      <form action={updateBoardSettings} className="stack">
        <section className="panel" aria-labelledby="identity-heading">
          <h2 className="panel-heading" id="identity-heading" style={{ marginBottom: 4 }}>
            Board identity
          </h2>
          <p className="panel-note" style={{ marginBottom: 16 }}>
            Shown on outbound notices and the public /verify lookup.
          </p>
          <div className="form-grid">
            <label className="field-label" style={{ gridColumn: "1 / -1" }}>
              Board name
              <input id="name" name="name" type="text" required maxLength={200} defaultValue={board.name} />
            </label>
            <div>
              <label className="field-label">
                Admin email
                <input
                  id="adminEmail"
                  name="adminEmail"
                  type="email"
                  defaultValue={board.adminEmail ?? ""}
                  placeholder="board-admin@texas.gov"
                  aria-describedby="adminEmail-hint"
                />
              </label>
              <p className="field-hint" id="adminEmail-hint" style={{ marginTop: 6 }}>
                Fallback recipient for the daily summary if no dedicated address is set.
              </p>
            </div>
            <div>
              <label className="field-label">
                Daily summary email
                <input
                  id="dailySummaryEmail"
                  name="dailySummaryEmail"
                  type="email"
                  defaultValue={board.dailySummaryEmail ?? ""}
                  placeholder="compliance@texas.gov"
                  aria-describedby="dailySummaryEmail-hint"
                />
              </label>
              <p className="field-hint" id="dailySummaryEmail-hint" style={{ marginTop: 6 }}>
                Where the daily compliance digest is sent.
              </p>
            </div>
          </div>
          <div className="inset" style={{ marginTop: 16 }}>
            <p className="field-hint">
              State:{" "}
              <span className="cell-strong">
                {stateName(board.state)} ({board.state})
              </span>
              . Locked. Contact AADB to migrate.
            </p>
          </div>
        </section>

        <section className="panel" aria-labelledby="defaults-heading">
          <h2 className="panel-heading" id="defaults-heading" style={{ marginBottom: 4 }}>
            Audit &amp; notice defaults
          </h2>
          <p className="panel-note" style={{ marginBottom: 16 }}>
            Pre-fill values for the audit form and the notice composer. You can always override per run.
          </p>
          <div className="form-grid">
            <div>
              <label className="field-label">
                Default sample size (%)
                <input
                  id="defaultSamplePercent"
                  name="defaultSamplePercent"
                  type="number"
                  min={5}
                  max={50}
                  step={1}
                  required
                  defaultValue={settings.defaultSamplePercent}
                  aria-describedby="defaultSamplePercent-hint"
                />
              </label>
              <p className="field-hint" id="defaultSamplePercent-hint" style={{ marginTop: 6 }}>
                Pre-selected on the &ldquo;Run audit&rdquo; form (5–50%).
              </p>
            </div>
            <div>
              <label className="field-label">
                Deficiency response window (days)
                <input
                  id="deficiencyResponseDays"
                  name="deficiencyResponseDays"
                  type="number"
                  min={7}
                  max={180}
                  step={1}
                  required
                  defaultValue={settings.deficiencyResponseDays}
                  aria-describedby="deficiencyResponseDays-hint"
                />
              </label>
              <p className="field-hint" id="deficiencyResponseDays-hint" style={{ marginTop: 6 }}>
                Used to pre-fill the deadline date on the initial notice composer (7–180 days).
              </p>
            </div>
          </div>
        </section>

        <section className="panel" aria-labelledby="automation-heading">
          <h2 className="panel-heading" id="automation-heading" style={{ marginBottom: 4 }}>
            Automation
          </h2>
          <p className="panel-note" style={{ marginBottom: 16 }}>
            Toggle the nightly behaviors. Turning a toggle off pauses that cron pass for this board only.
          </p>
          <ul className="row-list">
            <SettingToggle
              name="autoFollowup30d"
              label="Send 30-day follow-up notices automatically"
              hint="When a deficiency has been open 30+ days and no follow-up has been sent."
              defaultChecked={settings.autoFollowup30d}
            />
            <SettingToggle
              name="autoFinal7d"
              label="Send 7-day final warnings automatically"
              hint="Sent when the deadline is within the next 7 days."
              defaultChecked={settings.autoFinal7d}
            />
            <SettingToggle
              name="dailySummaryEnabled"
              label="Email me a daily compliance digest"
              hint="Yesterday's resolved / sent / escalated counts + currently open totals. Skips silent days."
              defaultChecked={settings.dailySummaryEnabled}
            />
            <SettingToggle
              name="publicLookupEnabled"
              label="Show this board's records on the public /verify lookup"
              hint="Public certificate lookup uses verified-only records and never reveals license numbers from name searches."
              defaultChecked={settings.publicLookupEnabled}
            />
          </ul>
        </section>

        <div>
          <button type="submit" className="btn btn-primary">
            Save settings
          </button>
        </div>
      </form>
    </div>
  );
}

function SettingToggle({
  name,
  label,
  hint,
  defaultChecked,
}: {
  name: string;
  label: string;
  hint: string;
  defaultChecked: boolean;
}) {
  return (
    <li className="row-item">
      <label
        htmlFor={name}
        style={{ display: "flex", alignItems: "flex-start", gap: 12, cursor: "pointer" }}
      >
        <input
          id={name}
          name={name}
          type="checkbox"
          defaultChecked={defaultChecked}
          aria-describedby={`${name}-hint`}
          style={{ width: 16, height: 16, marginTop: 2, flexShrink: 0, cursor: "pointer", accentColor: "var(--accent)" }}
        />
        <span style={{ minWidth: 0 }}>
          <span className="row-title" style={{ display: "block" }}>
            {label}
          </span>
          <span className="row-meta" id={`${name}-hint`} style={{ display: "block", marginTop: 2 }}>
            {hint}
          </span>
        </span>
      </label>
    </li>
  );
}
