import type { NavCounts, NavItem, NavSection } from "@/lib/nav/portal-nav";
import {
  ConsoleBreadcrumb,
  ConsoleMobileHeader,
  ConsoleNavGroups,
  ConsoleSidebarFoot,
} from "@/components/console/console-nav";
import { ConsoleSearch, type ConsoleSearchConfig } from "@/components/console/console-search";
import { SiteLogo } from "@/components/site-logo";

/*
  Console shell for every signed-in area: admin, reviewer, the DentalACE
  provider (company) portal, Verify (/board) and ProTrack. Navy sidebar with
  count badges, top bar with breadcrumb + search, main column. Styles:
  app/portal-ui.css (scoped under .pui). The sidebar shows the homepage logo
  (components/site-logo.tsx) and the area's feature name. `product` picks the accent: admin,
  reviewer and company keep the gold DentalACE details; "verify" (blue) and
  "protrack" (teal) add the product line. ProTrack builds on the Verify layer
  and only swaps the colors.
*/

export type ConsoleProduct = "admin" | "reviewer" | "company" | "verify" | "protrack";

/** The feature name under the logo, the same names as the /home hub cards.
 *  Shown in the area's accent colour (gold, Verify blue, ProTrack teal). */
const FEATURE_NAME: Record<ConsoleProduct, string> = {
  admin: "Admin",
  reviewer: "Review Queue",
  company: "DentalACE",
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
  const featureName = FEATURE_NAME[product];
  return (
    <div className={PRODUCT_CLASS[product]}>
      <ConsoleMobileHeader
        nav={nav}
        counts={counts}
        initials={initials}
        brand={<SiteLogo badge={false} />}
        switchLinks={switchLinks}
        homeHref={homeHref}
      />

      <aside className="sidebar">
        <div className="sidebar-top">
          <div className="sidebar-brand">
            {/* The homepage logo (always this one). Its "AADB Program" badge
                is left off here, as the homepage does on narrow screens: the
                230px sidebar cannot fit both on one line. */}
            <SiteLogo badge={false} />
            <p className="feature-name">{featureName}</p>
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
