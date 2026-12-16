import Link from "next/link";
import { memberDisplayName, pointOfContactId } from "@/lib/admin/company-members";
import { companyTabHref } from "@/lib/admin/company-tabs";
import { AttentionList, type AttentionRow } from "@/components/console/attention-list";
import type { CompanyRecord } from "@/lib/admin/company-record";

/*
  Overview: is this provider's attendee link working, and who is on the
  account. The two health rows mirror the dashboard's "Needs attention" items
  for this one company and link to the tab that fixes them.
*/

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

  // Same rows as the dashboard inbox, for this one company.
  const health: AttentionRow[] = [];
  if (blocked) {
    health.push({
      key: "blocked",
      severity: "critical",
      title: `${liveLinks} attendee ${liveLinks === 1 ? "link is" : "links are"} turning students away`,
      detail:
        "No certificates left" +
        (waiting > 0 ? ` · ${waiting} ${waiting === 1 ? "student" : "students"} waiting to be emailed` : ""),
      href: companyTabHref(company.id, "billing"),
      actionLabel: "Add certificates",
    });
  }
  if (needsQuiz > 0) {
    health.push({
      key: "quiz",
      severity: "high",
      title: `${needsQuiz} active ${needsQuiz === 1 ? "course is" : "courses are"} missing a certificate quiz`,
      detail: "Attendees see \u201cnot configured for certificates\u201d",
      href: companyTabHref(company.id, "courses"),
      actionLabel: "Fix courses",
    });
  }

  return (
    <>
      <section className="panel" aria-labelledby="health-heading">
        <h2 className="panel-heading" id="health-heading">Attendee links</h2>
        <AttentionList
          animate={false}
          items={health}
          empty={
            <>
              <strong>Working.</strong>{" "}
              {liveLinks > 0
                ? `${liveLinks} live ${liveLinks === 1 ? "link" : "links"} can issue certificates.`
                : "This company has no live course or event links right now."}
            </>
          }
        />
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
