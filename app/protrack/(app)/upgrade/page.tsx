import { ConsolePageHeader } from "@/components/console/console-shell";
import { formatPrice } from "@/lib/billing/catalog";
import { PRO_PLANS } from "@/lib/billing/pro-plans";
import { requireUser } from "@/lib/auth/session";
import { isProActive } from "@/lib/protrack/require-pro";
import {
  startProCheckout,
  cancelProSubscription,
} from "@/lib/billing/pro-checkout-actions";

const dateFmt = new Intl.DateTimeFormat("en-US", {
  month: "long",
  day: "numeric",
  year: "numeric",
});

const FREE_FEATURES = [
  "CE dashboard with live progress",
  "Unlimited certificate uploads",
  "Automatic DentalACE certificate sync",
  "All 50-state requirements",
  "Multi-state license tracking (all your jurisdictions)",
];

const PRO_FEATURES = [
  "Everything in Free",
  "Renewal reminders (90 / 60 / 30 / 7 days)",
  "Downloadable PDF for your dental board (audit-ready)",
];

export default async function UpgradePage({
  searchParams,
}: {
  searchParams: Promise<{ gate?: string; error?: string; canceled?: string }>;
}) {
  const { gate, error, canceled } = await searchParams;
  const user = await requireUser();
  const pro = isProActive(user);

  return (
    <div className="page-wide">
      <ConsolePageHeader title="ProTrack Pro" subtitle="Stay audit-ready and never miss a renewal deadline." />

      {gate === "pro" ? (
        <p className="banner">
          Renewal reminders and a downloadable PDF for your dental board are Pro features. Upgrade below to unlock
          them.
        </p>
      ) : null}
      {canceled ? (
        <p className="banner" role="status">
          Your Pro plan was canceled. You are back on the Free plan.
        </p>
      ) : null}
      {error ? (
        <p className="banner banner-error" role="alert">
          Something went wrong starting checkout. Please try again.
        </p>
      ) : null}

      <div className="two-col">
        {/* Free */}
        <section className="panel" aria-labelledby="free-plan-heading" style={{ display: "flex", flexDirection: "column" }}>
          <span className="hero-kicker" id="free-plan-heading" style={{ color: "var(--ink-muted)" }}>
            Free
          </span>
          <span className="hero-big-num" style={{ marginTop: 6 }}>
            $0
          </span>
          <ul className="row-list" style={{ marginTop: 14, flex: 1 }}>
            {FREE_FEATURES.map((f) => (
              <li key={f} className="row-item" style={{ padding: "8px 0" }}>
                <span className="step-desc" style={{ display: "flex", gap: 8, color: "var(--ink-body)" }}>
                  <CheckIcon /> {f}
                </span>
              </li>
            ))}
          </ul>
          {!pro ? (
            <p className="plan-pill" style={{ marginTop: 18, textAlign: "center", padding: "8px 0" }}>
              Your current plan
            </p>
          ) : null}
        </section>

        {/* Pro */}
        <section
          className="panel hero-panel"
          aria-labelledby="pro-plan-heading"
          style={{ display: "flex", flexDirection: "column", borderColor: "var(--accent)", marginTop: 0 }}
        >
          <div className="panel-heading-row" style={{ marginBottom: 0 }}>
            <span className="hero-kicker" id="pro-plan-heading">
              ProTrack Pro
            </span>
            {pro ? <span className="status-pill status-complete">Active</span> : null}
          </div>
          <span className="hero-big-num" style={{ marginTop: 6 }}>
            {formatPrice(PRO_PLANS.pro_monthly.amountCents)}
            <span className="hero-big-unit">/mo</span>
          </span>
          <ul className="row-list" style={{ marginTop: 14, flex: 1 }}>
            {PRO_FEATURES.map((f) => (
              <li key={f} className="row-item" style={{ padding: "8px 0" }}>
                <span className="step-desc" style={{ display: "flex", gap: 8, color: "var(--ink-heading)" }}>
                  <CheckIcon /> {f}
                </span>
              </li>
            ))}
          </ul>

          {pro ? (
            <div className="inset">
              <p className="step-desc">
                Active{user.proExpiresAt ? ` until ${dateFmt.format(user.proExpiresAt)}` : ""}.
              </p>
              <form action={cancelProSubscription}>
                <button type="submit" className="btn">
                  Cancel subscription
                </button>
              </form>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 18 }}>
              <form action={startProCheckout}>
                <input type="hidden" name="planId" value={PRO_PLANS.pro_annual.id} />
                <button type="submit" className="primary-btn" style={{ width: "100%", justifyContent: "space-between" }}>
                  <span>Go Pro, annual</span>
                  <span style={{ fontVariantNumeric: "tabular-nums" }}>
                    {formatPrice(PRO_PLANS.pro_annual.amountCents)}/yr
                  </span>
                </button>
              </form>
              <form action={startProCheckout}>
                <input type="hidden" name="planId" value={PRO_PLANS.pro_monthly.id} />
                <button type="submit" className="secondary-btn" style={{ width: "100%", justifyContent: "space-between" }}>
                  <span>Go Pro, monthly</span>
                  <span style={{ fontVariantNumeric: "tabular-nums" }}>
                    {formatPrice(PRO_PLANS.pro_monthly.amountCents)}/mo
                  </span>
                </button>
              </form>
              <p className="field-hint" style={{ textAlign: "center" }}>
                Annual saves about{" "}
                {formatPrice(PRO_PLANS.pro_monthly.amountCents * 12 - PRO_PLANS.pro_annual.amountCents)} a year.
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function CheckIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }}>
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}
