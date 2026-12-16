"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { NavItem, NavSection } from "@/lib/nav/portal-nav";
import type { NavCounts } from "@/lib/admin/attention-rules";

/*
  Client pieces of the admin shell (components/admin/admin-shell.tsx): the
  grouped nav with count badges, the breadcrumb in the top bar, and the
  mobile header with its drawer. Client components because only they can
  read the current path in the App Router.
*/

function activeItem(nav: NavSection[], pathname: string): { section?: string; item: NavItem } | null {
  let best: { section?: string; item: NavItem } | null = null;
  for (const s of nav) {
    for (const i of s.items) {
      const match = pathname === i.href || pathname.startsWith(i.href + "/");
      if (match && (!best || i.href.length > best.item.href.length)) best = { section: s.label, item: i };
    }
  }
  return best;
}

const BADGE_NOUN: Record<NonNullable<NavItem["badgeKey"]>, [string, string]> = {
  lockedAttendees: ["locked attendee", "locked attendees"],
  accessRequests: ["access request waiting", "access requests waiting"],
  blockedLinks: ["provider turning students away", "providers turning students away"],
  newLeads: ["new lead this week", "new leads this week"],
};

export function AdminNavGroups({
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
    <nav className="nav-groups" aria-label="Admin navigation" style={style}>
      {nav.map((section) => (
        <div key={section.label}>
          {section.label ? <div className="nav-group-label">{section.label}</div> : null}
          <ul className="nav-list">
            {section.items.map((item) => {
              const count = item.badgeKey ? (counts[item.badgeKey] ?? 0) : 0;
              const isActive = item.href === activeHref;
              const [one, many] = item.badgeKey ? BADGE_NOUN[item.badgeKey] : ["", ""];
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className={isActive ? "nav-link active" : "nav-link"}
                    aria-current={isActive ? "page" : undefined}
                  >
                    <span>{item.label}</span>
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

export function AdminBreadcrumb({ nav }: { nav: NavSection[] }) {
  const pathname = usePathname();
  const hit = activeItem(nav, pathname);
  if (!hit) return <div className="breadcrumb" />;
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
          <span>{hit.section ?? "Admin"}</span>
          <span className="breadcrumb-sep">/</span>
          <span className="breadcrumb-current">{hit.item.label}</span>
        </>
      )}
    </div>
  );
}

export function AdminMobileHeader({
  nav,
  counts,
  initials,
  brand,
}: {
  nav: NavSection[];
  counts: NavCounts;
  initials: string;
  brand: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  // Close on navigation (state reset during render, as in PortalSidebar).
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
        aria-controls="admin-mobile-drawer"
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

      <div className={open ? "mobile-drawer open" : "mobile-drawer"} id="admin-mobile-drawer">
        <AdminNavGroups nav={nav} counts={counts} style={{ marginTop: 0, gap: 14 }} />
        <form action="/api/auth/signout" method="POST" className="sidebar-foot">
          <button type="submit" className="sign-out-btn">Sign out</button>
        </form>
      </div>
    </header>
  );
}
