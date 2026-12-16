import { renameCompany } from "@/lib/admin/company-rename";
import { setCompanyFeature } from "@/lib/admin/company-features";
import { COMPANY_FEATURES, COMPANY_FEATURE_LABEL, type CompanyFeature } from "@/lib/admin/company-feature-rules";
import type { CompanyRecord } from "@/lib/admin/company-record";

/*
  Settings: the company's name and its optional features. Both forms post to
  the same server actions as before (audited as before).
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

export function SettingsTab({ record }: { record: CompanyRecord }) {
  const { company } = record;
  return (
    <>
      <section className="panel" aria-labelledby="name-heading">
        <h2 className="panel-heading" id="name-heading">Company name</h2>
        <form action={renameCompany} style={{ display: "flex", flexDirection: "column", gap: 12, maxWidth: 560 }}>
          <input type="hidden" name="companyId" value={company.id} />
          <label className="field-label">
            Name
            <input type="text" name="name" defaultValue={company.name} required minLength={2} maxLength={200} />
          </label>
          <p className="field-hint">
            Updates the name everywhere it appears, including ProTrack records synced from this company&apos;s
            certificates. The change is recorded in the audit log.
          </p>
          <div>
            <button type="submit" className="btn btn-primary">Rename company</button>
          </div>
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
                    <button type="submit" className={on ? "btn" : "btn btn-primary"}>
                      {on ? "Turn off" : "Turn on"} {COMPANY_FEATURE_LABEL[f]}
                    </button>
                  </form>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}
