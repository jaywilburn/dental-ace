import Link from "next/link";
import { memberDisplayName, pointOfContactId } from "@/lib/admin/company-members";
import { companyTabHref } from "@/lib/admin/company-tabs";
import type { CompanyRecord } from "@/lib/admin/company-record";

/*
  Overview: is this provider's attendee link working, and who is on the
  account. The two health rows mirror the dashboard's "Needs attention" items
  for this one company and link to the tab that fixes them.
*/

function Chevron() {
  return (
    <span className="finding-chevron" aria-hidden="true">
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        <polyline points="9 18 15 12 9 6" />
      </svg>
    </span>
  );
}

export function OverviewTab({ record }: { record: CompanyRecord }) {
  const { company, needsQuiz, liveLinks, waiting } = record;
  const pocId = pointOfContactId(company.users);
  const blocked = company.certBalance <= 0 && liveLinks > 0;
  const address = [
    company.addressLine1,
    company.addressLine2,
    [company.city, company.state, company.zip].filter(Boolean).join(", "),
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <>
      <section className="panel" aria-labelledby="health-heading">
        <h2 className="panel-heading" id="health-heading">Attendee links</h2>
        {!blocked && needsQuiz === 0 ? (
          <p className="empty-state">
            <strong>Working.</strong>{" "}
            {liveLinks > 0
              ? `${liveLinks} live ${liveLinks === 1 ? "link" : "links"} can issue certificates.`
              : "This company has no live course or event links right now."}
          </p>
        ) : (
          <div className="finding-list">
            {blocked ? (
              <div className="finding-item" style={{ opacity: 1, transform: "none" }}>
                <div className="finding-row">
                  <span className="severity-badge sev-critical">
                    <span className="severity-diamond" />
                    critical
                  </span>
                  <span className="finding-copy">
                    <span className="finding-title">
                      {liveLinks} attendee {liveLinks === 1 ? "link is" : "links are"} turning students away
                    </span>
                    <span className="finding-desc">
                      No certificates left
                      {waiting > 0 ? ` · ${waiting} ${waiting === 1 ? "student" : "students"} waiting to be emailed` : ""}
                    </span>
                  </span>
                  <Link href={companyTabHref(company.id, "billing")} className="action-btn btn-critical">
                    Add certificates
                  </Link>
                  <Chevron />
                </div>
              </div>
            ) : null}
            {needsQuiz > 0 ? (
              <div className="finding-item" style={{ opacity: 1, transform: "none" }}>
                <div className="finding-row">
                  <span className="severity-badge sev-high">
                    <span className="severity-diamond" />
                    high
                  </span>
                  <span className="finding-copy">
                    <span className="finding-title">
                      {needsQuiz} active {needsQuiz === 1 ? "course is" : "courses are"} missing a certificate quiz
                    </span>
                    <span className="finding-desc">Attendees see &ldquo;not configured for certificates&rdquo;</span>
                  </span>
                  <Link href={companyTabHref(company.id, "courses")} className="action-btn btn-high">
                    Fix courses
                  </Link>
                  <Chevron />
                </div>
              </div>
            ) : null}
          </div>
        )}
      </section>

      <section className="panel" aria-labelledby="contact-heading">
        <h2 className="panel-heading" id="contact-heading">Contact</h2>
        <div className="two-col">
          <div>
            <p className="field-label">Email</p>
            <p className="row-meta">{company.contactEmail ?? "Not provided"}</p>
          </div>
          <div>
            <p className="field-label">Phone</p>
            <p className="row-meta">{company.contactPhone ?? "Not provided"}</p>
          </div>
          <div>
            <p className="field-label">Address</p>
            <p className="row-meta">{address || "Not provided"}</p>
          </div>
        </div>
      </section>

      <section className="panel" aria-labelledby="members-heading">
        <h2 className="panel-heading" id="members-heading">Members</h2>
        {company.users.length === 0 ? (
          <p className="empty-state">No linked accounts yet.</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th className="num">Joined</th>
                </tr>
              </thead>
              <tbody>
                {company.users.map((u) => (
                  <tr key={u.id}>
                    <td className="company-name">
                      <span style={{ display: "inline-flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
                        <Link href={`/admin/users/${u.id}`} className="text-link">
                          {memberDisplayName(u)}
                        </Link>
                        {u.id === pocId ? <span className="tag tag-medium">Point of contact</span> : null}
                        {u.staffRole !== "NONE" ? (
                          <span className="tag">{u.staffRole === "ADMIN" ? "Admin" : "Reviewer"}</span>
                        ) : null}
                      </span>
                    </td>
                    <td>{u.email}</td>
                    <td className="num">
                      {u.createdAt.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
