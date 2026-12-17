import Link from "next/link";
import { ConsolePageHeader as PageHeader } from "@/components/console/console-shell";
import { requireStaff } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { AADB_SHARE_PERCENT, splitRevenue } from "@/lib/billing/pro-payments";
import { REVSHARE_PERCENT } from "@/lib/billing/revshare";
import { PRO_PLANS } from "@/lib/billing/pro-plans";

/*
  ProTrack Pro subscribers and revenue, for AADB admins. Counts come from
  pro_subscriptions (kept in sync by the Stripe subscription webhooks); money
  comes from pro_payments (one row per paid invoice, written by
  invoice.payment_succeeded). Nothing here calls Stripe. Stripe stays the source
  of truth for payouts and refunds: a refund is not subtracted here, because
  there is no in-app refund flow and Stripe sends no event we record for it.
*/

const usd = (cents: number) =>
  (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
const day = (d: Date) =>
  d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

const PAYMENTS_SHOWN = 50;

export default async function ProtrackProPage() {
  await requireStaff("ADMIN");

  const now = new Date();
  const yearStart = new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 864e5);

  const [subs, payments] = await Promise.all([
    prisma.proSubscription.findMany({
      orderBy: { createdAt: "desc" },
      select: {
        stripeSubscriptionId: true,
        stripeCustomerId: true,
        status: true,
        interval: true,
        currentPeriodEnd: true,
        cancelAtPeriodEnd: true,
        createdAt: true,
        user: { select: { id: true, email: true, firstName: true, lastName: true } },
      },
    }),
    prisma.proPayment.findMany({
      orderBy: { paidAt: "desc" },
      select: { id: true, stripeSubscriptionId: true, stripeCustomerId: true, amountCents: true, paidAt: true },
    }),
  ]);

  const live = subs.filter((s) => s.status === "ACTIVE" || s.status === "TRIALING");
  const pastDue = subs.filter((s) => s.status === "PAST_DUE").length;
  const canceled = subs.filter((s) => s.status === "CANCELED").length;
  const monthly = live.filter((s) => s.interval === "MONTH").length;
  const annual = live.length - monthly;

  const allTime = splitRevenue(payments.map((p) => p.amountCents));
  const ytd = splitRevenue(payments.filter((p) => p.paidAt >= yearStart).map((p) => p.amountCents));
  const last30 = splitRevenue(payments.filter((p) => p.paidAt >= thirtyDaysAgo).map((p) => p.amountCents));

  // pro_subscriptions keeps one row per user, so a resubscribe replaces the
  // subscription id. Fall back to the Stripe customer, which stays the same,
  // so payments from the earlier subscription still show who paid.
  const subscriberBySub = new Map(subs.map((s) => [s.stripeSubscriptionId, s.user]));
  const subscriberByCustomer = new Map(subs.map((s) => [s.stripeCustomerId, s.user]));
  const nameOf = (u: { email: string; firstName: string | null; lastName: string | null }) =>
    [u.firstName, u.lastName].filter(Boolean).join(" ") || u.email;

  const kpis = [
    { label: "Active subscribers", value: live.length.toLocaleString("en-US"), meta: `${monthly} monthly · ${annual} annual` },
    { label: "Past due", value: pastDue.toLocaleString("en-US"), meta: "Payment failed, still Pro" },
    { label: "Canceled", value: canceled.toLocaleString("en-US"), meta: "Not resubscribed" },
    { label: "Gross revenue", value: usd(allTime.grossCents), meta: "All time" },
  ];

  return (
    <div className="page-wide">
      <PageHeader
        title="ProTrack Pro"
        subtitle="Paid ProTrack subscribers and the revenue they bring in"
      />

      <section className="kpi-row kpi-row-4" aria-label="ProTrack Pro totals">
        {kpis.map((k) => (
          <div key={k.label} className="kpi-tile">
            <span className="kpi-label">{k.label}</span>
            <span className="kpi-value">{k.value}</span>
            <span className="stat-note">{k.meta}</span>
          </div>
        ))}
      </section>

      <section className="panel" aria-labelledby="revenue-heading">
        <h2 className="panel-heading" id="revenue-heading">Revenue</h2>
        <div className="table-scroll">
          <table className="data-table" style={{ minWidth: 560 }}>
            <thead>
              <tr>
                <th>Period</th>
                <th className="num">Gross</th>
                <th className="num">AADB ({AADB_SHARE_PERCENT}%)</th>
                <th className="num">John Stamper Media ({REVSHARE_PERCENT}%)</th>
              </tr>
            </thead>
            <tbody>
              {(
                [
                  ["Last 30 days", last30],
                  [`${now.getUTCFullYear()} to date`, ytd],
                  ["All time", allTime],
                ] as const
              ).map(([label, r]) => (
                <tr key={label}>
                  <td className="cell-strong">{label}</td>
                  <td className="num">{usd(r.grossCents)}</td>
                  <td className="num cell-strong">{usd(r.aadbCents)}</td>
                  <td className="num">{usd(r.partnerCents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="panel-note" style={{ marginTop: 12, maxWidth: "78ch" }}>
          AADB&apos;s share is before Stripe processing fees, which AADB pays. Refunds are not subtracted; check
          Stripe (Billing, then Subscriptions) for refunds and payouts. Payments are recorded from December 2026,
          when there were no paying subscribers yet.
        </p>
      </section>

      <section className="panel" aria-labelledby="subscribers-heading">
        <h2 className="panel-heading" id="subscribers-heading">Subscribers</h2>
        {subs.length === 0 ? (
          <p className="empty-state">
            No one has subscribed to ProTrack Pro yet. Subscribers will be listed here as soon as they upgrade in
            ProTrack.
          </p>
        ) : (
          <div className="table-scroll">
            <table className="data-table wide">
              <thead>
                <tr>
                  <th>Subscriber</th>
                  <th>Plan</th>
                  <th>Status</th>
                  <th className="num">Started</th>
                  <th className="num">Renews or ends</th>
                </tr>
              </thead>
              <tbody>
                {subs.map((s) => {
                  const canceling = s.status === "ACTIVE" && s.cancelAtPeriodEnd;
                  return (
                    <tr key={s.stripeSubscriptionId}>
                      <td>
                        <Link href={`/admin/users/${s.user.id}`} className="text-link">
                          {nameOf(s.user)}
                        </Link>
                        <span className="cell-sub">
                          {s.user.email}
                        </span>
                      </td>
                      <td>
                        {s.interval === "MONTH"
                          ? `Monthly (${usd(PRO_PLANS.pro_monthly.amountCents)})`
                          : `Annual (${usd(PRO_PLANS.pro_annual.amountCents)})`}
                      </td>
                      <td>
                        <span className={canceling ? "tag tag-pending" : statusTagClass(s.status)}>
                          {canceling ? "Active, canceling" : statusLabel(s.status)}
                        </span>
                      </td>
                      <td className="num">{day(s.createdAt)}</td>
                      <td className="num">
                        {s.status === "CANCELED" ? "Ended" : `${s.cancelAtPeriodEnd ? "Ends" : "Renews"} ${day(s.currentPeriodEnd)}`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel" aria-labelledby="payments-heading">
        <h2 className="panel-heading" id="payments-heading">Recent payments</h2>
        {payments.length === 0 ? (
          <p className="empty-state">
            No ProTrack Pro payments recorded yet. Each paid invoice, including renewals, will be listed here.
          </p>
        ) : (
          <div className="table-scroll">
            <table className="data-table" style={{ minWidth: 520 }}>
              <thead>
                <tr>
                  <th>Paid</th>
                  <th>Subscriber</th>
                  <th className="num">Amount</th>
                </tr>
              </thead>
              <tbody>
                {payments.slice(0, PAYMENTS_SHOWN).map((p) => {
                  const u =
                    (p.stripeSubscriptionId ? subscriberBySub.get(p.stripeSubscriptionId) : undefined) ??
                    (p.stripeCustomerId ? subscriberByCustomer.get(p.stripeCustomerId) : undefined);
                  return (
                    <tr key={p.id}>
                      <td style={{ whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{day(p.paidAt)}</td>
                      <td className="cell-strong">{u ? nameOf(u) : "Unknown subscriber"}</td>
                      <td className="num">{usd(p.amountCents)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function statusLabel(status: string): string {
  switch (status) {
    case "ACTIVE":
      return "Active";
    case "TRIALING":
      return "Trial";
    case "PAST_DUE":
      return "Past due";
    case "INCOMPLETE":
      return "Incomplete";
    default:
      return "Canceled";
  }
}

/** Console tag colour for a subscription status (visual only). */
function statusTagClass(status: string): string {
  switch (status) {
    case "ACTIVE":
      return "tag tag-approved";
    case "TRIALING":
      return "tag tag-medium";
    case "PAST_DUE":
    case "INCOMPLETE":
      return "tag tag-high";
    default:
      return "tag";
  }
}
