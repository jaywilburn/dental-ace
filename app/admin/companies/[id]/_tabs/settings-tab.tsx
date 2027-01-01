import { renameCompany } from "@/lib/admin/company-rename";
import { setCompanyFeature } from "@/lib/admin/company-features";
import { COMPANY_FEATURES, COMPANY_FEATURE_LABEL, type CompanyFeature } from "@/lib/admin/company-feature-rules";
import { APP_TIME_ZONE } from "@/lib/admin/course-add-rules";
import type { CompanyRecord } from "@/lib/admin/company-record";
import { ApiAccessPanel } from "@/components/admin/api-access-panel";
import { Button, FormActions } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

/*
  Settings: the company's name, its optional features and its API credentials.
  The first two forms post to the same server actions as before (audited as
  before). Fields use components/ui (app/forms.css).
*/

// Labels come from company-feature-rules so the buttons, the success message
// and the audit summary all name a feature alike.
export const FEATURE_COPY: Record<CompanyFeature, { title: string; description: string }> = {
  surveyEnabled: {
    title: "Event surveys",
    description:
      "Adds a custom, ungraded survey to this company's event attendee links. The company and admins can edit it.",
  },
  attendanceCodesEnabled: {
    title: "Attendance codes",
    description:
      "Lets selective events ask attendees to type a code announced in each session instead of answering a multiple choice question.",
  },
};

const DAY = { month: "short", day: "numeric", year: "numeric", timeZone: APP_TIME_ZONE } as const;

function fmtDay(d: Date): string {
  return d.toLocaleDateString("en-US", DAY);
}

function fmtTime(d: Date): string {
  return d.toLocaleString("en-US", { ...DAY, hour: "numeric", minute: "2-digit", timeZoneName: "short" });
}

export function SettingsTab({ record }: { record: CompanyRecord }) {
  const { company } = record;
  return (
    <>
      <section className="panel" aria-labelledby="name-heading">
        <h2 className="panel-heading" id="name-heading">Company name</h2>
        <form action={renameCompany}>
          <input type="hidden" name="companyId" value={company.id} />
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="company-name" required>
                Name
              </FieldLabel>
              <Input
                id="company-name"
                type="text"
                name="name"
                defaultValue={company.name}
                required
                minLength={2}
                maxLength={200}
                aria-describedby="company-name-hint"
              />
              <FieldDescription id="company-name-hint">
                Updates the name everywhere it appears, including ProTrack records synced from this company&apos;s
                certificates. The change is recorded in the audit log.
              </FieldDescription>
            </Field>
            <FormActions divider={false}>
              <Button type="submit">Rename company</Button>
            </FormActions>
          </FieldGroup>
        </form>
      </section>

      <section className="panel" aria-labelledby="features-heading" id="features">
        <h2 className="panel-heading" id="features-heading">Features</h2>
        <p className="field-hint" style={{ marginTop: -8, marginBottom: 12 }}>
          Optional features for this company. Turning one off hides it but keeps anything already set up. Changes
          are recorded in the audit log.
        </p>
        <ul className="row-list">
          {COMPANY_FEATURES.map((f) => {
            const on = company[f];
            return (
              <li key={f} className="row-item">
                <div className="row-main">
                  <div style={{ minWidth: 0, flex: "1 1 320px" }}>
                    <p className="row-title" style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      {FEATURE_COPY[f].title}
                      <span className={on ? "tag tag-medium" : "tag"}>{on ? "On" : "Off"}</span>
                    </p>
                    <p className="row-meta">{FEATURE_COPY[f].description}</p>
                  </div>
                  <form action={setCompanyFeature}>
                    <input type="hidden" name="companyId" value={company.id} />
                    <input type="hidden" name="feature" value={f} />
                    <input type="hidden" name="enabled" value={on ? "false" : "true"} />
                    <Button type="submit" variant={on ? "secondary" : "primary"} size="sm">
                      {on ? "Turn off" : "Turn on"} {COMPANY_FEATURE_LABEL[f]}
                    </Button>
                  </form>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <ApiAccessPanel
        companyId={company.id}
        credentials={company.apiCredentials.map((c) => ({
          id: c.id,
          label: c.label,
          mode: c.mode,
          clientId: c.clientId,
          secretLast4: c.secretLast4,
          createdOn: fmtDay(c.createdAt),
          lastUsedAt: c.lastUsedAt ? fmtTime(c.lastUsedAt) : null,
          revokedOn: c.revokedAt ? fmtDay(c.revokedAt) : null,
        }))}
      />
    </>
  );
}
