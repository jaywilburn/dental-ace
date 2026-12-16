import type { NavCounts, NavItem, NavSection } from "@/lib/nav/portal-nav";
import {
  ConsoleBreadcrumb,
  ConsoleMobileHeader,
  ConsoleNavGroups,
  ConsoleSidebarFoot,
} from "@/components/console/console-nav";
import { ConsoleSearch, type ConsoleSearchConfig } from "@/components/console/console-search";

/*
  Console shell for every signed-in area: admin, reviewer, the DentalACE
  provider (company) portal, Verify (/board) and ProTrack. Navy sidebar with
  count badges, top bar with breadcrumb + search, main column. Styles:
  app/portal-ui.css (scoped under .pui). `product` picks the accent: admin,
  reviewer and company keep the gold DentalACE details; "verify" (blue) and
  "protrack" (teal) add the product line. ProTrack builds on the Verify layer
  and only swaps the colors.
*/

export type ConsoleProduct = "admin" | "reviewer" | "company" | "verify" | "protrack";

function BrandRow() {
  return (
    <div className="brand-row">
      <svg className="brand-mark" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M7 4C4.8 4 3.5 5.8 3.5 8.5c0 3.2 1.5 5.4 2.3 8.2.5 1.8 1.2 3.3 2.4 3.3 1.1 0 1.6-1.6 2.2-3.4.4-1.2 1.1-1.6 1.6-1.6s1.2.4 1.6 1.6c.6 1.8 1.1 3.4 2.2 3.4 1.2 0 1.9-1.5 2.4-3.3.8-2.8 2.3-5 2.3-8.2C20.5 5.8 19.2 4 17 4c-1.8 0-3.1 1-5 1s-3.2-1-5-1z" />
      </svg>
      <span className="wordmark">
        Dental<span className="wordmark-ace">ACE</span>
      </span>
      <span className="wordmark-tag">One</span>
    </div>
  );
}

const PRODUCT_LABEL: Record<ConsoleProduct, string | null> = {
  admin: null,
  reviewer: null,
  company: null,
  verify: "Verify",
  protrack: "ProTrack",
};

/** Breadcrumb lead when the matched nav group has no label. */
const BREADCRUMB_FALLBACK: Record<ConsoleProduct, string> = {
  admin: "Admin",
  reviewer: "Accreditation",
  company: "DentalACE",
  verify: "Verify",
  protrack: "ProTrack",
};

const PRODUCT_CLASS: Record<ConsoleProduct, string> = {
  admin: "pui pui-frame",
  reviewer: "pui pui-frame",
  company: "pui pui-frame",
  verify: "pui pui-verify pui-frame",
  protrack: "pui pui-verify pui-protrack pui-frame",
};

export function ConsoleShell({
  product,
  nav,
  counts,
  userName,
  userSubtitle,
  initials,
  search,
  topBarExtra,
  sidebarNote,
  switchLinks,
  homeHref,
  children,
}: {
  product: ConsoleProduct;
  nav: NavSection[];
  counts: NavCounts;
  userName: string;
  /** Second line under the name (the board, on Verify). */
  userSubtitle?: string;
  initials: string;
  /** Top-bar search; omitted on ProTrack (a licensee's own data is small). */
  search?: ConsoleSearchConfig;
  /** Shown at the right of the top bar instead of search (the plan tag on ProTrack). */
  topBarExtra?: React.ReactNode;
  /** Small note under the nav (the committee rule, for reviewers). */
  sidebarNote?: React.ReactNode;
  switchLinks?: NavItem[];
  homeHref?: string;
  children: React.ReactNode;
}) {
  const productLabel = PRODUCT_LABEL[product];
  return (
    <div className={PRODUCT_CLASS[product]}>
      <ConsoleMobileHeader
        nav={nav}
        counts={counts}
        initials={initials}
        brand={<BrandRow />}
        switchLinks={switchLinks}
        homeHref={homeHref}
      />

      <aside className="sidebar">
        <div className="sidebar-top">
          <div>
            <BrandRow />
            {productLabel ? (
              <div className="product-wordmark">
                <span className="product-dot" aria-hidden="true" />
                <span>{productLabel}</span>
              </div>
            ) : null}
          </div>
          {userSubtitle ? (
            <div className="admin-row has-meta">
              <div className="admin-avatar" aria-hidden="true">{initials}</div>
              <div className="admin-meta">
                <span className="admin-name" title={userName}>{userName}</span>
                <span className="admin-board">{userSubtitle}</span>
              </div>
            </div>
          ) : (
            <div className="admin-row">
              <div className="admin-info">
                <div className="admin-avatar" aria-hidden="true">{initials}</div>
                <span className="admin-name" title={userName}>{userName}</span>
              </div>
            </div>
          )}
          <ConsoleNavGroups nav={nav} counts={counts} />
          {sidebarNote ? <div className="sidebar-note">{sidebarNote}</div> : null}
        </div>
        <ConsoleSidebarFoot switchLinks={switchLinks} homeHref={homeHref} />
      </aside>

      <div className="main-area">
        <div className="top-bar">
          <ConsoleBreadcrumb nav={nav} fallback={BREADCRUMB_FALLBACK[product]} />
          {search ? <ConsoleSearch {...search} /> : topBarExtra ?? null}
        </div>
        <main className="main-column">{children}</main>
      </div>
    </div>
  );
}

/** Page title block for console pages; `action` sits on the right (e.g. Run audit). */
export function ConsolePageHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <header className={action ? "page-header has-action" : "page-header"}>
      <div style={{ minWidth: 0 }}>
        <h1 className="page-title">{title}</h1>
        {subtitle ? <p className="page-subtitle">{subtitle}</p> : null}
      </div>
      {action}
    </header>
  );
}

/** Initials from a first/last name, else from the email's local part. */
export function consoleInitials(user: { email: string; firstName: string | null; lastName: string | null }): string {
  const fromName = [user.firstName, user.lastName].map((p) => p?.trim()[0]?.toUpperCase() ?? "").join("");
  if (fromName) return fromName;
  const local = user.email.split("@")[0] ?? user.email;
  const parts = local.split(/[._-]/).filter(Boolean).slice(0, 2);
  if (parts.length === 0) return "?";
  return parts.map((p) => p[0]?.toUpperCase() ?? "").join("");
}
