import { ConsolePageHeader as PageHeader } from "@/components/console/console-shell";
import { requireDentalAce } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { txnLabel, txnQuantityText } from "@/lib/billing/transaction-labels";

/*
  Billing History — paginated table of all billing_transactions rows for the
  company. For Phase 1 we render the most recent 50 in one page; pagination
  drops in when there's more than a screen of data.
*/

export default async function BillingHistoryPage({
  searchParams,
}: {
  searchParams: Promise<{ just?: string }>;
}) {
  const user = await requireDentalAce();
  const { just } = await searchParams;

  if (!user.companyId) {
    return (
      <PageHeader
        title="Billing History"
        subtitle="No company is linked to your account."
      />
    );
  }

  const txns = await prisma.billingTransaction.findMany({
    where: { companyId: user.companyId },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  const fmtDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });

  return (
    <div className="page-wide">
      <PageHeader title="Billing History" subtitle="Every purchase and balance change on this company, newest first" />

      {just === "success" ? (
        <p className="banner banner-ok" role="status">
          Payment successful. Your balance has been updated.
        </p>
      ) : null}

      <section className="panel" style={{ padding: 0, overflow: "hidden" }}>
        {txns.length === 0 ? (
          <p className="empty-state" style={{ padding: 24 }}>
            No billing transactions yet. Buy application credits or a certificate bundle to get started.
          </p>
        ) : (
          <div className="table-scroll">
            <table className="data-table wide">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Type</th>
                  <th>Description</th>
                  <th className="num">Amount</th>
                  <th>Receipt</th>
                </tr>
              </thead>
              <tbody>
                {txns.map((txn) => (
                  <tr key={txn.id}>
                    <td style={{ whiteSpace: "nowrap" }}>{fmtDate.format(txn.createdAt)}</td>
                    <td className="cell-strong">{txnLabel(txn.type)}</td>
                    <td>{txnQuantityText(txn.type, txn.quantity)}</td>
                    <td className="num cell-strong">
                      {txn.amountCents > 0
                        ? `$${(txn.amountCents / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}`
                        : "No charge"}
                    </td>
                    <td>
                      {txn.stripePaymentId ? (
                        <span className="cell-id" title={txn.stripePaymentId}>
                          {txn.stripePaymentId.slice(0, 14)}…
                        </span>
                      ) : (
                        <span className="row-meta">None</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
