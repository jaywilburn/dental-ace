import Link from "next/link";
import { ConsolePageHeader } from "@/components/console/console-shell";
import { categoryTag } from "@/lib/protrack/next-steps-rules";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { LicenseType } from "@prisma/client";
import { US_STATES, licenseTypeLong, stateName } from "@/lib/protrack/reference";
import {
  computeRequirementProgress,
  formatHours,
  formatLabel,
  parseCategories,
  type ProgressCertificate,
} from "@/lib/protrack/progress";

/*
  CE requirements for the licensee's own states. Scoped to the states where
  the user holds a license (client feedback, 2026-06: showing all 50 states
  was noise); states without loaded requirements show as pending John's
  authoritative file.
*/
export default async function StatesPage() {
  const user = await requireUser();

  const licenses = await prisma.userLicense.findMany({
    where: { licenseeId: user.id },
    select: { state: true, licenseType: true, isPrimary: true },
    orderBy: [{ isPrimary: "desc" }, { state: "asc" }],
  });
  const primary = licenses.find((l) => l.isPrimary) ?? licenses[0] ?? null;
  const licenseType = primary?.licenseType ?? LicenseType.RDH;
  const primaryState = primary?.state ?? null;

  const requirements = licenses.length
    ? await prisma.stateRequirement.findMany({
        where: {
          OR: licenses.map((l) => ({
            state: l.state,
            licenseType: l.licenseType,
          })),
        },
      })
    : [];
  const byKey = new Map(
    requirements.map((r) => [`${r.state}-${r.licenseType}`, r]),
  );

  // The licensee's certificates, to show real progress on their primary state.
  const certs = primaryState
    ? await prisma.ceCertificate.findMany({
        where: { licenseeId: user.id },
        select: { category: true, hours: true, deliveryFormat: true },
      })
    : [];

  const primaryReq = primary
    ? byKey.get(`${primary.state}-${primary.licenseType}`)
    : null;

  return (
    <div className="page-wide">
      <ConsolePageHeader
        title="State CE Requirements"
        subtitle={`Continuing-education requirements for the states where you hold a ${licenseTypeLong(licenseType)} license.`}
      />

      <p className="banner banner-warn">
        Requirements are provisional and being confirmed board by board. Loaded states show real numbers; the rest
        are coming soon. ProTrack tracks your hours; it does not certify compliance.
      </p>

      {primaryReq ? (
        <PrimaryStateCard
          state={primaryReq.state}
          licenseType={licenseType}
          totalHours={Number(primaryReq.totalHours)}
          cycleMonths={primaryReq.cycleMonths}
          categoriesJson={primaryReq.categories}
          certs={certs.map((c) => ({ category: c.category, hours: Number(c.hours), deliveryFormat: c.deliveryFormat }))}
        />
      ) : null}

      <section className="panel" aria-labelledby="your-states-heading">
        <div className="panel-heading-row">
          <h2 className="panel-heading" id="your-states-heading">Your states</h2>
          <Link href="/protrack/multistate" className="panel-link">
            Add a state
          </Link>
        </div>
        {licenses.length === 0 ? (
          <p className="empty-state">
            Add a license to see your state&apos;s CE requirements.{" "}
            <Link href="/protrack/multistate" className="text-link">
              Add a license
            </Link>
          </p>
        ) : (
          <div className="category-grid">
            {licenses.map((license) => {
              const code = license.state;
              const req = byKey.get(`${code}-${license.licenseType}`);
              const isPrimary = code === primaryState;
              return (
                <div key={`${code}-${license.licenseType}`} className="category-card">
                  <div className="category-top">
                    <span className="category-name">{US_STATES[code] ?? code}</span>
                    {isPrimary ? <span className="status-pill status-progress">Primary</span> : null}
                  </div>
                  <p className="step-desc">
                    {req ? `${formatHours(Number(req.totalHours))} hours · ${cycleLabel(req.cycleMonths)}` : "Not loaded yet"}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

function cycleLabel(months: number): string {
  if (months === 12) return "Annual";
  return `${Math.round(months / 12)}-year cycle`;
}

function PrimaryStateCard({
  state,
  licenseType,
  totalHours,
  cycleMonths,
  categoriesJson,
  certs,
}: {
  state: string;
  licenseType: LicenseType;
  totalHours: number;
  cycleMonths: number;
  categoriesJson: unknown;
  certs: ProgressCertificate[];
}) {
  const categories = parseCategories(categoriesJson);
  const progress = computeRequirementProgress({ totalHours, categories }, certs);

  return (
    <section className="panel hero-panel" aria-labelledby="primary-state-heading">
      <div className="panel-heading-row">
        <h2 className="panel-heading" id="primary-state-heading">
          {stateName(state)}, {licenseTypeLong(licenseType)}
        </h2>
        <span className="plan-pill">
          {formatHours(totalHours)} hours · {cycleLabel(cycleMonths)}
        </span>
      </div>
      {progress.categories.length === 0 ? (
        <p className="empty-state">This state lists a total only, with no category requirements.</p>
      ) : (
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Category</th>
                <th>Format</th>
                <th className="num">Your hours</th>
                <th>Progress</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {progress.categories.map((cat) => {
                const pct = cat.required > 0 ? Math.min(100, Math.round((cat.earned / cat.required) * 100)) : 100;
                const tag = categoryTag(cat);
                return (
                  <tr key={cat.name}>
                    <td className="company-name">{cat.name}</td>
                    <td>{formatLabel(cat.format)}</td>
                    <td className="num">
                      {formatHours(cat.earned)} of {formatHours(cat.required)}
                    </td>
                    <td style={{ minWidth: 140 }}>
                      <div className="mini-track" aria-hidden="true">
                        <span
                          className={`mini-fill ${tag.cls === "status-complete" ? "is-done" : tag.cls === "status-short" ? "is-warn" : ""}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </td>
                    <td>
                      <span className={`status-pill ${tag.cls}`}>{tag.label}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
