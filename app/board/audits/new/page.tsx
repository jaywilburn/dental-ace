import { ConsolePageHeader } from "@/components/console/console-shell";
import { requireBoard } from "@/lib/board/scope";
import { prisma } from "@/lib/prisma";
import { runAudit } from "@/lib/board/audits/run";
import { LicenseType } from "@prisma/client";
import { parseStoredSettings } from "@/lib/board/settings/schema";
import { Button, FormActions } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { Choice, ChoiceGrid, Input } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select-field";

/*
  /board/audits/new: single-page form to configure a random audit.

  Inputs (unchanged; posted to the runAudit server action, which creates the
  batch + selections + deficiencies in one transaction and redirects to
  /board/audits/[id]):
   - name (free text, required)
   - renewalCycle (free-text label, not used for filtering today)
   - licenseType (ALL or DDS_DMD/RDH/DA)
   - samplePercent (10/15/20/25)
*/

const SAMPLES = [10, 15, 20, 25] as const;

const LICENSE_LABELS: Record<LicenseType | "ALL", string> = {
  ALL: "All license types",
  DDS_DMD: "Dentist (DDS/DMD)",
  RDH: "Hygienist (RDH)",
  DA: "Assistant (DA)",
};

export default async function NewAuditPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { board } = await requireBoard();
  const { error } = await searchParams;
  const settings = parseStoredSettings(board.settings);

  // Counts per license type so the form can preview the audit size before
  // submission. Counts are scoped to the board's state.
  const counts = await prisma.userLicense.groupBy({
    by: ["licenseType"],
    where: { state: board.state },
    _count: { _all: true },
  });
  const totalCount = counts.reduce((acc, c) => acc + c._count._all, 0);

  // Snap the saved default (5-50) to the closest of the four options.
  const defaultSample = SAMPLES.reduce((best, s) =>
    Math.abs(s - settings.defaultSamplePercent) < Math.abs(best - settings.defaultSamplePercent) ? s : best,
  );

  return (
    <div className="page-wide">
      <ConsolePageHeader
        title="Run an audit"
        subtitle={`Pick a sample size and license type. Verify checks CE compliance for a random sample of ${board.state} licensees.`}
      />

      {error ? (
        <p className="banner banner-error" role="alert">
          {error}
        </p>
      ) : null}

      <section className="panel">
        <form action={runAudit}>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="audit-name" required>
                Audit name
              </FieldLabel>
              <Input id="audit-name" name="name" placeholder="Spring 2026 audit" required minLength={3} maxLength={120} />
            </Field>

            <Field>
              <FieldLabel htmlFor="audit-renewalCycle" required>
                Renewal cycle
              </FieldLabel>
              <Input
                id="audit-renewalCycle"
                name="renewalCycle"
                placeholder="2024-2026"
                required
                minLength={1}
                maxLength={40}
                defaultValue="2024-2026"
                aria-describedby="audit-renewalCycle-hint"
              />
              <FieldDescription id="audit-renewalCycle-hint">
                A label for this audit. The audit includes every licensee of the chosen license type, whatever their
                cycle.
              </FieldDescription>
            </Field>

            <Field>
              <FieldLabel htmlFor="audit-licenseType">License type</FieldLabel>
              <SelectField
                id="audit-licenseType"
                name="licenseType"
                defaultValue="ALL"
                options={[
                  { value: "ALL", label: `${LICENSE_LABELS.ALL} (${totalCount} licensees)` },
                  ...counts.map((c) => ({
                    value: c.licenseType,
                    label: `${LICENSE_LABELS[c.licenseType]} (${c._count._all} licensees)`,
                  })),
                ]}
              />
            </Field>

            <FieldSet>
              <FieldLegend>Sample size</FieldLegend>
              <ChoiceGrid>
                {SAMPLES.map((pct) => (
                  <Choice key={pct} name="samplePercent" value={pct} defaultChecked={pct === defaultSample}>
                    {pct}% of licensees
                  </Choice>
                ))}
              </ChoiceGrid>
            </FieldSet>
          </FieldGroup>

          <div className="inset">
            <p className="field-hint">
              Licensees are picked at random, and each one&apos;s CE status is recorded at the moment the audit runs.
              Certificates uploaded afterwards do not change the audit&apos;s result.
            </p>
          </div>
          <FormActions>
            <Button type="submit">Run audit</Button>
          </FormActions>
        </form>
      </section>
    </div>
  );
}
