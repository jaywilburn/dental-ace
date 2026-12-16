import { LicenseType } from "@prisma/client";
import { ConsolePageHeader } from "@/components/console/console-shell";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { LICENSE_TYPE_OPTIONS, licenseTypeShort, stateName } from "@/lib/protrack/reference";
import { JurisdictionOptions } from "@/components/jurisdiction-options";
import {
  computeRequirementProgress,
  formatHours,
  parseCategories,
  type ProgressCertificate,
} from "@/lib/protrack/progress";
import { addStateLicense } from "@/lib/protrack/license-actions";

/*
  Multi-state tracking, included in the Free tier (client June 2026). One
  progress card per license; certificates count toward every state whose
  requirements list their category. The add-license form posts the same
  fields as before to addStateLicense.
*/

const dateFmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });

type CardStatus = { label: string; cls: string; fill: string };

export default async function MultiStatePage({
  searchParams,
}: {
  searchParams: Promise<{ added?: string; error?: string }>;
}) {
  const user = await requireUser();
  const { added, error } = await searchParams;

  const [licenses, certRows, requirements] = await Promise.all([
    prisma.userLicense.findMany({
      where: { licenseeId: user.id },
      orderBy: [{ isPrimary: "desc" }, { state: "asc" }],
    }),
    prisma.ceCertificate.findMany({
      where: { licenseeId: user.id },
      select: { category: true, hours: true, deliveryFormat: true },
    }),
    prisma.stateRequirement.findMany(),
  ]);

  const certs: ProgressCertificate[] = certRows.map((c) => ({
    category: c.category,
    hours: Number(c.hours),
    deliveryFormat: c.deliveryFormat,
  }));
  const reqMap = new Map(requirements.map((r) => [`${r.state}:${r.licenseType}`, r]));

  return (
    <div className="page-wide">
      <ConsolePageHeader
        title="Multi-State Tracking"
        subtitle="Track CE for every state you are licensed in. Each certificate counts toward every state that accepts its category."
      />

      {added ? (
        <p className="banner" role="status">
          State license added.
        </p>
      ) : null}
      {error ? (
        <p className="banner banner-error" role="alert">
          {error === "duplicate"
            ? "You already track that state and license type."
            : error === "limit"
              ? "You can track up to 10 licenses."
              : "Please check the license details and try again."}
        </p>
      ) : null}

      <div className="category-grid">
        {licenses.map((license) => {
          const requirement = reqMap.get(`${license.state}:${license.licenseType}`);
          const progress = requirement
            ? computeRequirementProgress(
                { totalHours: Number(requirement.totalHours), categories: parseCategories(requirement.categories) },
                certs,
              )
            : null;

          const status: CardStatus = !progress
            ? { label: "No data yet", cls: "status-muted", fill: "" }
            : progress.remaining <= 0 && progress.categories.every((c) => c.needed <= 0)
              ? { label: "On track", cls: "status-complete", fill: "is-done" }
              : progress.categories.some((c) => c.status === "not_started")
                ? { label: "Needs attention", cls: "status-short", fill: "is-warn" }
                : { label: "In progress", cls: "status-progress", fill: "" };

          const gaps = progress ? progress.categories.filter((c) => c.needed > 0).map((c) => c.name) : [];

          return (
            <div key={license.id} className="category-card">
              <div>
                <div className="category-top">
                  <span>
                    <span className="category-name" style={{ fontSize: 15 }}>
                      {stateName(license.state)}
                    </span>
                    {license.isPrimary ? (
                      <span className="tag tag-medium" style={{ marginLeft: 8 }}>
                        Primary
                      </span>
                    ) : null}
                  </span>
                  <span className={`status-pill ${status.cls}`}>{status.label}</span>
                </div>
                <p className="row-meta" style={{ marginTop: 4 }}>
                  {licenseTypeShort(license.licenseType)} · <span className="mono">{license.licenseNumber}</span> ·
                  renews {dateFmt.format(license.renewalDate)}
                </p>
              </div>

              {progress ? (
                <div>
                  <div className="category-hours-row">
                    <span className="category-hours">
                      {formatHours(progress.totalCompleted)}{" "}
                      <span className="category-hours-req">/ {formatHours(progress.totalRequired)} hrs</span>
                    </span>
                    <span className="category-pct">{progress.pct}%</span>
                  </div>
                  <div className="mini-track" aria-hidden="true">
                    <span className={`mini-fill ${status.fill}`} style={{ width: `${progress.pct}%` }} />
                  </div>
                  <p className="step-desc" style={{ marginTop: 8 }}>
                    {gaps.length > 0 ? `Still need: ${gaps.join(", ")}` : "All categories complete"}
                  </p>
                </div>
              ) : (
                <p className="step-desc">
                  Requirements for this state are not loaded yet. Your certificates are still saved.
                </p>
              )}
            </div>
          );
        })}

        <form action={addStateLicense} className="category-card" style={{ borderStyle: "dashed" }}>
          <span className="category-name" style={{ fontSize: 15 }}>
            Add a state or province license
          </span>
          <label className="field-label">
            State or province
            <select name="state" defaultValue="" required>
              <option value="" disabled>
                Choose one
              </option>
              <JurisdictionOptions />
            </select>
          </label>
          <label className="field-label">
            License type
            <select name="licenseType" defaultValue={LicenseType.RDH} required>
              {LICENSE_TYPE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field-label">
            License number
            <input name="licenseNumber" required />
          </label>
          <div>
            <button type="submit" className="btn btn-primary">
              Add license
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
