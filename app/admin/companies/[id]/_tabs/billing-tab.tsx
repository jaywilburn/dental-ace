import { adjustAppCredits, adjustCertBalance } from "@/lib/admin/billing-overrides";
import { txnLabel } from "@/lib/billing/transaction-labels";
import type { CompanyRecord } from "@/lib/admin/company-record";
import { Button, FormActions } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

/*
  Balances & billing: the two balance adjustments (lib/admin/billing-overrides.ts,
  unchanged) side by side, then the company's recent transactions. The two
  forms stay visually distinct because an admin once granted 155 application
  credits meaning certificates (2026-07-29).
*/

export function BillingTab({ record }: { record: CompanyRecord }) {
  const { company } = record;
  return (
    <>
      <section className="panel" aria-labelledby="adjust-heading">
        <h2 className="panel-heading" id="adjust-heading">Adjust balances</h2>
        <p className="field-hint" style={{ marginTop: -8, marginBottom: 16, maxWidth: "62ch" }}>
          These are two separate balances. Application credits pay to submit a course for accreditation;
          certificates are used up when an attendee claims one. Check the heading before you apply.
        </p>
        <div className="two-col">
          <form action={adjustAppCredits} className="inset" style={{ marginTop: 0 }}>
            <input type="hidden" name="companyId" value={company.id} />
            <FieldGroup>
              <div>
                <p className="row-title">Application credits</p>
                <p className="row-meta">
                  {company.applicationCredits.toLocaleString("en-US")} available now
                </p>
              </div>
              <Field>
                <FieldLabel htmlFor="app-credits-delta" required>
                  Change by
                </FieldLabel>
                <Input
                  id="app-credits-delta"
                  type="number"
                  name="delta"
                  step={1}
                  required
                  placeholder="e.g. 5 to add, -5 to remove"
                  aria-describedby="app-credits-delta-hint"
                />
                <FieldDescription id="app-credits-delta-hint">
                  Use a negative number to reverse a grant made to the wrong balance. Never below zero.
                </FieldDescription>
              </Field>
              <FormActions divider={false}>
                <Button type="submit">Apply to application credits</Button>
              </FormActions>
            </FieldGroup>
          </form>

          <form action={adjustCertBalance} className="inset" style={{ marginTop: 0 }}>
            <input type="hidden" name="companyId" value={company.id} />
            <FieldGroup>
              <div>
                <p className="row-title">Certificates</p>
                <p className="row-meta">
                  {company.certBalance.toLocaleString("en-US")} left now
                </p>
              </div>
              <Field>
                <FieldLabel htmlFor="cert-balance-delta" required>
                  Change by
                </FieldLabel>
                <Input
                  id="cert-balance-delta"
                  type="number"
                  name="delta"
                  step={1}
                  required
                  placeholder="e.g. 100 to add, -10 to remove"
                  aria-describedby="cert-balance-delta-hint"
                />
                <FieldDescription id="cert-balance-delta-hint">
                  Use a negative number to remove. The balance never goes below zero.
                </FieldDescription>
              </Field>
              <FormActions divider={false}>
                <Button type="submit">Apply to certificates</Button>
              </FormActions>
            </FieldGroup>
          </form>
        </div>
      </section>

      <section className="panel" aria-labelledby="transactions-heading">
        <h2 className="panel-heading" id="transactions-heading">Recent transactions</h2>
        {company.billingTransactions.length === 0 ? (
          <p className="empty-state">No transactions yet.</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Type</th>
                  <th className="num">Quantity</th>
                  <th className="num">Amount</th>
                </tr>
              </thead>
              <tbody>
                {company.billingTransactions.map((t) => (
                  <tr key={t.id}>
                    <td>
                      {t.createdAt.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                    </td>
                    <td>{txnLabel(t.type)}</td>
                    <td className="num">{t.quantity > 0 ? `+${t.quantity}` : t.quantity}</td>
                    <td className="num">${(t.amountCents / 100).toFixed(2)}</td>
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
