import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { pendingKindsFor } from "@/lib/auth/access-requests";
import { EntryWordmark } from "@/components/entry/wordmark";
import { ProductIcon, type ProductKey } from "@/components/entry/product-icon";
import "@/app/entry.css";

/*
  Platform home/hub. A logged-in account lands here (homePathFor → /home) and
  picks a feature it has access to. Features are derived from entitlements plus
  any PENDING access requests (shows "Under review" status cards).
  ProTrack is always available.

  Design: the approved Juice hub (app/entry.css). Each card's dark panel shows
  only the product's icon and name (Jay, 2026-12-17: no mock data). Admin gets
  the wide row under the grid.
*/
type Tone = "teal" | "gold" | "blue" | "ink";

type Feature = {
  href: string;
  title: string;
  product: ProductKey;
  desc: string;
  /** Shown in the blue notice box while a request is under review. */
  notice?: string;
  tag?: { label: string; tone: "teal" | "new" | "review" };
  cta?: string;
  tone: Tone;
};

export default async function HomeHub({
  searchParams,
}: {
  searchParams: Promise<{ requested?: string }>;
}) {
  const [user, { requested }] = await Promise.all([
    requireUser(),
    searchParams,
  ]);
  const pending = await pendingKindsFor(user.id);
  const name = user.firstName ?? user.email;
  const UNDER_REVIEW = { label: "Under review", tone: "review" } as const;

  const features: Feature[] = [
    {
      href: "/protrack",
      title: "ProTrack",
      product: "protrack",
      desc: "Track your continuing education against your state requirements.",
      tag: { label: user.protrackTier === "PRO" ? "Pro" : "Free", tone: "teal" },
      tone: "teal",
    },
  ];

  // DentalACE card: full access → pending → register CTA
  if (user.companyId) {
    features.push({
      href: "/company",
      title: "DentalACE",
      product: "dentalace",
      desc: "Submit courses for accreditation and issue certificates.",
      tone: "gold",
    });
  } else if (pending.has("COMPANY")) {
    features.push({
      href: "/company",
      title: "DentalACE",
      product: "dentalace",
      desc: "Submit courses for accreditation and issue certificates.",
      notice: "Your organization registration is under review. We will email you once a decision is made.",
      tag: UNDER_REVIEW,
      cta: "View status",
      tone: "blue",
    });
  } else {
    features.push({
      href: "/company/register",
      title: "DentalACE",
      product: "dentalace",
      desc: "Register your organization to submit courses for accreditation and issue certificates.",
      tag: { label: "New", tone: "new" },
      cta: "Create your organization",
      tone: "gold",
    });
  }

  // Verify card: full access → pending → omit (no broken pre-account link)
  if (user.verifyAccess) {
    features.push({
      href: "/board",
      title: "Verify",
      product: "verify",
      desc: "Run audits, send deficiency notices, and track resolution.",
      tone: "blue",
    });
  } else if (pending.has("BOARD")) {
    features.push({
      href: "/board",
      title: "Verify",
      product: "verify",
      desc: "Run audits, send deficiency notices, and track resolution.",
      notice: "Your state board registration is under review. We will email you once a decision is made.",
      tag: UNDER_REVIEW,
      cta: "View status",
      tone: "blue",
    });
  }
  // else: omit Verify entirely, so there is no broken pre-account link and no redirect loop

  // Staff cards
  if (user.staffRole === "REVIEWER" || user.staffRole === "ADMIN") {
    features.push({
      href: "/reviewer",
      title: "Review Queue",
      product: "review",
      desc: "Review and approve course applications.",
      tone: "ink",
    });
  } else if (pending.has("REVIEWER") || pending.has("ADMIN")) {
    features.push({
      href: "/request-access/staff",
      title: "AADB Staff",
      product: "review",
      desc: "Review and approve course applications.",
      notice: "Your staff access request is under review.",
      tag: UNDER_REVIEW,
      cta: "View status",
      tone: "blue",
    });
  }

  const isAdmin = user.staffRole === "ADMIN";
  const showStaffLine =
    user.staffRole === "NONE" && !pending.has("REVIEWER") && !pending.has("ADMIN");

  return (
    <div className="entry entry-hub">
      <header className="entry-hub-header">
        <EntryWordmark href="/home" />
        <form action="/api/auth/signout" method="POST">
          <button type="submit" className="entry-signout">
            <span>Sign out</span>
            <span className="entry-signout-icon" aria-hidden="true">
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <line x1="6" y1="6" x2="18" y2="18" />
                <line x1="18" y1="6" x2="6" y2="18" />
              </svg>
            </span>
          </button>
        </form>
      </header>

      <main className="entry-hub-main">
        {requested === "staff" ? (
          <div className="entry-hub-notice entry-status" role="status">
            <span className="entry-status-text">
              Your staff access request was submitted. We will email you when it&#39;s decided.
            </span>
          </div>
        ) : null}

        <section className="entry-welcome" aria-labelledby="welcome-heading">
          <h1 id="welcome-heading" className="entry-welcome-title">
            Welcome back, {name}
          </h1>
          <p className="entry-welcome-sub">Choose a feature to continue.</p>
        </section>

        <section className="entry-feature-grid" aria-label="Your features">
          {features.map((f) => (
            <Link key={f.href} href={f.href} className="entry-feature-card">
              <div className="entry-product-panel" aria-hidden="true">
                <ProductIcon product={f.product} />
                <span>{f.title}</span>
              </div>
              <div className="entry-card-body">
                <div className="entry-card-title-row">
                  <h2 className="entry-card-title">{f.title}</h2>
                  {f.tag ? (
                    <span className="entry-tag" data-tone={f.tag.tone}>
                      {f.tag.label}
                    </span>
                  ) : null}
                </div>
                <p className="entry-card-desc">{f.desc}</p>
                {f.notice ? <p className="entry-card-notice">{f.notice}</p> : null}
                <div className="entry-card-footer">
                  <span className="entry-card-action" data-tone={f.tone === "ink" ? undefined : f.tone}>
                    {f.cta ?? "Open"}
                    <ArrowIcon />
                  </span>
                </div>
              </div>
            </Link>
          ))}
        </section>

        {isAdmin ? (
          <Link href="/admin" className="entry-admin-card">
            <div className="entry-admin-left">
              <span className="entry-admin-icon" aria-hidden="true">
                <ProductIcon product="admin" />
              </span>
              <div>
                <h2 className="entry-card-title">Admin</h2>
                <p className="entry-card-desc">Platform administration and overrides.</p>
              </div>
            </div>
            <span className="entry-card-action">
              Open
              <ArrowIcon />
            </span>
          </Link>
        ) : null}

        {showStaffLine ? (
          <p className="entry-staff-line">
            AADB staff?{" "}
            <Link href="/request-access/staff" className="entry-staff-link">
              Request reviewer or admin access
            </Link>
          </p>
        ) : null}
      </main>
    </div>
  );
}

function ArrowIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <line x1="5" y1="12" x2="19" y2="12" />
      <polyline points="13 6 19 12 13 18" />
    </svg>
  );
}
