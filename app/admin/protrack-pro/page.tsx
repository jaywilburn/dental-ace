import Link from "next/link";
import { ConsolePageHeader as PageHeader } from "@/components/console/console-shell";
import { PortalStatCard } from "@/components/portal-stat-card";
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

  return (
    <>
      <PageHeader
        title="ProTrack Pro"
        subtitle="Paid ProTrack subscribers and the revenue they bring in"
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <PortalStatCard
          label="Active subscribers"
          tone="green"
          value={live.length}
          meta={`${monthly} monthly · ${annual} annual`}
        />
        <PortalStatCard label="Past due" tone="gold" value={pastDue} meta="Payment failed, still Pro" />
        <PortalStatCard label="Canceled" tone="muted" value={canceled} meta="Not resubscribed" />
        <PortalStatCard label="Gross revenue" tone="blue" value={usd(allTime.grossCents)} meta="All time" />
      </div>

      <section className="mt-6 overflow-x-auto rounded-lg border border-border bg-white">
        <table className="w-full min-w-[560px] text-[12px]">
          <thead>
            <tr className="border-b border-border bg-surface text-left text-[10px] uppercase tracking-wide text-text-muted">
              <th className="px-4 py-2 font-semibold">Period</th>
              <th className="px-4 py-2 text-right font-semibold">Gross</th>
              <th className="px-4 py-2 text-right font-semibold">AADB ({AADB_SHARE_PERCENT}%)</th>
              <th className="px-4 py-2 text-right font-semibold">John Stamper Media ({REVSHARE_PERCENT}%)</th>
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
              <tr key={label} className="border-b border-border last:border-b-0">
                <td className="px-4 py-2 text-navy">{label}</td>
                <td className="px-4 py-2 text-right tabular-nums text-text-mid">{usd(r.grossCents)}</td>
                <td className="px-4 py-2 text-right font-semibold tabular-nums text-navy">{usd(r.aadbCents)}</td>
                <td className="px-4 py-2 text-right tabular-nums text-text-mid">{usd(r.partnerCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="border-t border-border px-4 py-2 text-[11px] text-text-muted">
          AADB&apos;s share is before Stripe processing fees, which AADB pays. Refunds are not subtracted; check
          Stripe (Billing, then Subscriptions) for refunds and payouts. Payments are recorded from December 2026,
          when there were no paying subscribers yet.
        </p>
      </section>

      <h2 className="mt-8 text-sm font-semibold text-navy">Subscribers</h2>
      <div className="mt-2 overflow-x-auto rounded-lg border border-border bg-white">
        {subs.length === 0 ? (
          <p className="px-4 py-10 text-center text-[12px] text-text-muted">No one has subscribed to ProTrack Pro yet.</p>
        ) : (
          <table className="w-full min-w-[720px] text-[12px]">
            <thead>
              <tr className="border-b border-border bg-surface text-left text-[10px] uppercase tracking-wide text-text-muted">
                <th className="px-4 py-2 font-semibold">Subscriber</th>
                <th className="px-4 py-2 font-semibold">Plan</th>
                <th className="px-4 py-2 font-semibold">Status</th>
                <th className="px-4 py-2 font-semibold">Started</th>
                <th className="px-4 py-2 font-semibold">Renews or ends</th>
              </tr>
            </thead>
            <tbody>
              {subs.map((s) => (
                <tr key={s.stripeSubscriptionId} className="border-b border-border align-top last:border-b-0">
                  <td className="px-4 py-2 text-navy">
                    <Link href={`/admin/users/${s.user.id}`} className="font-medium text-ace-dark underline">
                      {nameOf(s.user)}
                    </Link>
                    <span className="block break-all text-[11px] text-text-muted">{s.user.email}</span>
                  </td>
                  <td className="px-4 py-2 text-text-mid">{s.interval === "MONTH"
                      ? `Monthly (${usd(PRO_PLANS.pro_monthly.amountCents)})`
                      : `Annual (${usd(PRO_PLANS.pro_annual.amountCents)})`}</td>
                  <td className="px-4 py-2 text-text-mid">
                    {s.status === "ACTIVE" && s.cancelAtPeriodEnd ? "Active, canceling" : statusLabel(s.status)}
                  </td>
                  <td className="px-4 py-2 text-text-mid">{day(s.createdAt)}</td>
                  <td className="px-4 py-2 text-text-mid">
                    {s.status === "CANCELED" ? "Ended" : `${s.cancelAtPeriodEnd ? "Ends" : "Renews"} ${day(s.currentPeriodEnd)}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <h2 className="mt-8 text-sm font-semibold text-navy">Recent payments</h2>
      <div className="mt-2 overflow-x-auto rounded-lg border border-border bg-white">
        {payments.length === 0 ? (
          <p className="px-4 py-10 text-center text-[12px] text-text-muted">No ProTrack Pro payments recorded yet.</p>
        ) : (
          <table className="w-full min-w-[520px] text-[12px]">
            <thead>
              <tr className="border-b border-border bg-surface text-left text-[10px] uppercase tracking-wide text-text-muted">
                <th className="px-4 py-2 font-semibold">Paid</th>
                <th className="px-4 py-2 font-semibold">Subscriber</th>
                <th className="px-4 py-2 text-right font-semibold">Amount</th>
              </tr>
            </thead>
            <tbody>
              {payments.slice(0, PAYMENTS_SHOWN).map((p) => {
                const u =
                  (p.stripeSubscriptionId ? subscriberBySub.get(p.stripeSubscriptionId) : undefined) ??
                  (p.stripeCustomerId ? subscriberByCustomer.get(p.stripeCustomerId) : undefined);
                return (
                  <tr key={p.id} className="border-b border-border last:border-b-0">
                    <td className="px-4 py-2 text-text-mid">{day(p.paidAt)}</td>
                    <td className="px-4 py-2 text-navy">{u ? nameOf(u) : "Unknown subscriber"}</td>
                    <td className="px-4 py-2 text-right tabular-nums text-text-mid">{usd(p.amountCents)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </>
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
