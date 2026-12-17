import { ConsolePageHeader } from "@/components/console/console-shell";
import { requireProtrackPro } from "@/lib/protrack/require-pro";
import { prisma } from "@/lib/prisma";
import { parseReminderSettings, REMINDER_LABELS, RENEWAL_THRESHOLDS } from "@/lib/protrack/reminders";
import { saveReminderSettings } from "@/lib/protrack/reminder-actions";
import { Button, FormActions } from "@/components/ui/button";
import { FieldDescription, FieldGroup, FieldSet } from "@/components/ui/field";
import { CheckboxRow, Choice, ChoiceGrid } from "@/components/ui/input";

/*
  Pro-gated reminder preferences. requireProtrackPro redirects FREE licensees to
  the upgrade page. Mirrors logic/protrack-dev-mockup-suite.html #reminders;
  the toggles use components/ui (app/forms.css).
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
          <FieldSet aria-labelledby="renewal-reminders-heading" aria-describedby="renewal-reminders-hint">
            <FieldDescription id="renewal-reminders-hint">
              We email you as your renewal date approaches.
            </FieldDescription>
            <ChoiceGrid columns={1}>
              {RENEWAL_THRESHOLDS.map((t) => (
                <Choice key={t.key} type="checkbox" name={t.key} defaultChecked={settings[t.key]}>
                  {REMINDER_LABELS[t.key]}
                </Choice>
              ))}
            </ChoiceGrid>
          </FieldSet>
        </section>

        <section className="panel" aria-labelledby="gap-alerts-heading">
          <h2 className="panel-heading" id="gap-alerts-heading">Category gap alerts</h2>
          <FieldGroup>
            <FieldDescription id="gap-alerts-hint">
              We flag required CE categories you have not completed as your deadline nears.
            </FieldDescription>
            <CheckboxRow name="categoryGap" defaultChecked={settings.categoryGap} aria-describedby="gap-alerts-hint">
              {REMINDER_LABELS.categoryGap}
            </CheckboxRow>
          </FieldGroup>
        </section>

        <FormActions divider={false}>
          <Button type="submit">Save preferences</Button>
        </FormActions>
      </form>
    </div>
  );
}
