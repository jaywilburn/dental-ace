"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { NavBadgeKey, NavCounts, NavItem, NavSection } from "@/lib/nav/portal-nav";

/*
  Client pieces of the console shell (components/console/console-shell.tsx):
  the grouped nav with count badges, the breadcrumb in the top bar, the
  sidebar footer (Switch product, Back to Home, Sign out) and the mobile
  header with its drawer. Client components because only they can read the
  current path in the App Router.
*/

function activeItem(nav: NavSection[], pathname: string): { section?: string; item: NavItem } | null {
  // The portal root (/admin, /board, /protrack, /company, /reviewer) is the first item; it only
  // matches its own URL, so a page outside the nav (e.g. /protrack/upgrade)
  // does not light up the dashboard.
  const root = nav[0]?.items[0]?.href;
  let best: { section?: string; item: NavItem; len: number } | null = null;
  const owns = (prefix: string) => pathname === prefix || pathname.startsWith(prefix + "/");
  for (const s of nav) {
    for (const i of s.items) {
      let len = -1;
      if (pathname === i.href || ((i.href !== root || i.matchChildren) && pathname.startsWith(i.href + "/"))) {
        len = i.href.length;
      }
      for (const extra of i.alsoOwns ?? []) {
        if (owns(extra) && extra.length > len) len = extra.length;
      }
      if (len >= 0 && (!best || len > best.len)) best = { section: s.label, item: i, len };
    }
  }
  return best;
}

// Screen-reader wording for each badge, so "Leads 5" is read as "5 new leads this week".
const BADGE_NOUN: Record<NavBadgeKey, [string, string]> = {
  lockedAttendees: ["locked attendee", "locked attendees"],
  accessRequests: ["access request waiting", "access requests waiting"],
  blockedLinks: ["provider turning students away", "providers turning students away"],
  newLeads: ["new lead this week", "new leads this week"],
  openDeficiencies: ["open deficiency", "open deficiencies"],
  noticesToSend: ["deficiency waiting for a notice", "deficiencies waiting for a notice"],
  reviewWaiting: ["item waiting for your vote", "items waiting for your vote"],
};

export function ConsoleNavGroups({
  nav,
  counts,
  style,
}: {
  nav: NavSection[];
  counts: NavCounts;
  style?: React.CSSProperties;
}) {
  const pathname = usePathname();
  const activeHref = activeItem(nav, pathname)?.item.href;

  return (
    <nav className="nav-groups" aria-label="Main navigation" style={style}>
      {nav.map((section) => (
        <div key={section.label ?? section.items[0]?.href}>
          {section.label ? <div className="nav-group-label">{section.label}</div> : null}
          <ul className="nav-list">
            {section.items.map((item) => {
              const count = item.badgeKey ? (counts[item.badgeKey] ?? 0) : 0;
              const isActive = item.href === activeHref;
              const [one, many] = item.badgeKey ? BADGE_NOUN[item.badgeKey] : ["", ""];
              if (item.external) {
                // Static files (the application worksheet PDF) open in a new tab.
                return (
                  <li key={item.href}>
                    <a href={item.href} target="_blank" rel="noopener noreferrer" className="nav-link">
                      <span className="nav-label">{item.label}</span>
                      <span className="sr-only"> (PDF, opens in a new tab)</span>
                      <svg className="nav-external" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M7 17L17 7" />
                        <polyline points="8 7 17 7 17 16" />
                      </svg>
                    </a>
                  </li>
                );
              }
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className={isActive ? "nav-link active" : "nav-link"}
                    aria-current={isActive ? "page" : undefined}
                  >
                    <span className="nav-label">{item.label}</span>
                    {count > 0 ? (
                      <span className="nav-badge">
                        <span aria-hidden="true">{count}</span>
                        <span className="sr-only">
                          , {count} {count === 1 ? one : many}
                        </span>
                      </span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export function ConsoleBreadcrumb({ nav, fallback }: { nav: NavSection[]; fallback: string }) {
  const pathname = usePathname();
  const hit = activeItem(nav, pathname);
  if (!hit) return <div className="breadcrumb">{fallback}</div>;
  const deeper = pathname !== hit.item.href;
  return (
    <div className="breadcrumb">
      {deeper ? (
        <>
          <Link href={hit.item.href}>{hit.item.label}</Link>
          <span className="breadcrumb-sep">/</span>
          <span className="breadcrumb-current">Details</span>
        </>
      ) : (
        <>
          <span>{hit.section ?? fallback}</span>
          <span className="breadcrumb-sep">/</span>
          <span className="breadcrumb-current">{hit.item.label}</span>
        </>
      )}
    </div>
  );
}

function ChevronRight() {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="9 18 15 12 9 6" />
    </svg>
  );
}

function SignOutButton() {
  return (
    <form action="/api/auth/signout" method="POST">
      <button className="sign-out-btn" type="submit">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
          <polyline points="16 17 21 12 16 7" />
          <line x1="21" y1="12" x2="9" y2="12" />
        </svg>
        <span>Sign out</span>
      </button>
    </form>
  );
}

/**
 * Sidebar footer. Admin shows only Sign out; product portals (Verify) also
 * list the account's other products and the Back to Home link.
 */
export function ConsoleSidebarFoot({ switchLinks, homeHref }: { switchLinks?: NavItem[]; homeHref?: string }) {
  if (!switchLinks?.length && !homeHref) {
    return (
      <div className="sidebar-foot">
        <SignOutButton />
      </div>
    );
  }
  return (
    <div className="sidebar-foot has-switch">
      {switchLinks?.length ? (
        <div>
          <div className="nav-group-label">Switch product</div>
          <ul className="switch-links">
            {switchLinks.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="switch-link">
                  <span>{l.label}</span>
                  <ChevronRight />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className="foot-actions">
        {homeHref ? (
          <Link href={homeHref} className="sign-out-btn">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polyline points="15 18 9 12 15 6" />
            </svg>
            <span>Back to Home</span>
          </Link>
        ) : null}
        <SignOutButton />
      </div>
    </div>
  );
}

export function ConsoleMobileHeader({
  nav,
  counts,
  initials,
  brand,
  switchLinks,
  homeHref,
}: {
  nav: NavSection[];
  counts: NavCounts;
  initials: string;
  brand: React.ReactNode;
  switchLinks?: NavItem[];
  homeHref?: string;
}) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  // Close on navigation (state reset during render, not in an effect).
  const [prevPathname, setPrevPathname] = useState(pathname);
  if (pathname !== prevPathname) {
    setPrevPathname(pathname);
    setOpen(false);
  }

  return (
    <header className="mobile-header">
      <button
        type="button"
        className="mobile-menu-btn"
        aria-label={open ? "Close navigation" : "Open navigation"}
        aria-expanded={open}
        aria-controls="console-mobile-drawer"
        onClick={() => setOpen((v) => !v)}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          {open ? (
            <path d="M6 6l12 12M18 6L6 18" />
          ) : (
            <>
              <line x1="3" y1="6" x2="21" y2="6" />
              <line x1="3" y1="12" x2="21" y2="12" />
              <line x1="3" y1="18" x2="21" y2="18" />
            </>
          )}
        </svg>
      </button>
      {brand}
      <div className="admin-avatar" aria-hidden="true">{initials}</div>

      <div className={open ? "mobile-drawer open" : "mobile-drawer"} id="console-mobile-drawer">
        <ConsoleNavGroups nav={nav} counts={counts} style={{ marginTop: 0, gap: 14 }} />
        <ConsoleSidebarFoot switchLinks={switchLinks} homeHref={homeHref} />
      </div>
    </header>
  );
}
