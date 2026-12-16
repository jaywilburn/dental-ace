import { ConsolePageHeader } from "@/components/console/console-shell";
import { requireProtrackPro } from "@/lib/protrack/require-pro";
import { prisma } from "@/lib/prisma";
import {
  parseReminderSettings,
  REMINDER_LABELS,
  RENEWAL_THRESHOLDS,
  type ReminderKey,
} from "@/lib/protrack/reminders";
import { saveReminderSettings } from "@/lib/protrack/reminder-actions";

/*
  Pro-gated reminder preferences. requireProtrackPro redirects FREE licensees to
  the upgrade page. Mirrors logic/protrack-dev-mockup-suite.html #reminders.
*/
export default async function RemindersPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string }>;
}) {
  const user = await requireProtrackPro();
  const { saved } = await searchParams;

  const record = await prisma.user.findUnique({
    where: { id: user.id },
    select: { reminderSettings: true },
  });
  const settings = parseReminderSettings(record?.reminderSettings);

  return (
    <div className="page-wide">
      <ConsolePageHeader
        title="Renewal Reminders"
        subtitle="Email alerts as your renewal date gets close, so you never miss a deadline."
      />

      {saved ? (
        <p className="banner" role="status">
          Reminder preferences saved.
        </p>
      ) : null}

      <form action={saveReminderSettings}>
        <section className="panel" aria-labelledby="renewal-reminders-heading">
          <h2 className="panel-heading" id="renewal-reminders-heading">Renewal deadline reminders</h2>
          <p className="field-hint" style={{ marginTop: -8, marginBottom: 8 }}>
            We email you as your renewal date approaches.
          </p>
          <ul className="row-list">
            {RENEWAL_THRESHOLDS.map((t) => (
              <ToggleRow key={t.key} name={t.key} label={REMINDER_LABELS[t.key]} defaultChecked={settings[t.key]} />
            ))}
          </ul>
        </section>

        <section className="panel" aria-labelledby="gap-alerts-heading">
          <h2 className="panel-heading" id="gap-alerts-heading">Category gap alerts</h2>
          <p className="field-hint" style={{ marginTop: -8, marginBottom: 8 }}>
            We flag required CE categories you have not completed as your deadline nears.
          </p>
          <ul className="row-list">
            <ToggleRow name="categoryGap" label={REMINDER_LABELS.categoryGap} defaultChecked={settings.categoryGap} />
          </ul>
        </section>

        <div style={{ marginTop: 18 }}>
          <button type="submit" className="btn btn-primary">
            Save preferences
          </button>
        </div>
      </form>
    </div>
  );
}

function ToggleRow({
  name,
  label,
  defaultChecked,
}: {
  name: ReminderKey;
  label: string;
  defaultChecked: boolean;
}) {
  return (
    <li className="row-item">
      <label className="row-main" style={{ cursor: "pointer" }}>
        <span className="row-title" style={{ fontWeight: 400 }}>
          {label}
        </span>
        <input
          type="checkbox"
          name={name}
          defaultChecked={defaultChecked}
          style={{ width: 16, height: 16, accentColor: "var(--accent)" }}
        />
      </label>
    </li>
  );
}
