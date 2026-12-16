import type { NavSection } from "@/lib/nav/portal-nav";
import type { NavCounts } from "@/lib/admin/attention-rules";
import { AdminBreadcrumb, AdminMobileHeader, AdminNavGroups } from "@/components/admin/admin-nav";
import { AdminSearch } from "@/components/admin/admin-search";

/*
  Admin-only app frame (navy sidebar, top bar with breadcrumb + global search,
  main column), built from the admin design system in app/admin/admin.css.
  Separate from PortalShell on purpose: the company, reviewer, ProTrack and
  Verify portals keep their own shell unchanged.
*/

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

export function AdminShell({
  nav,
  counts,
  adminName,
  initials,
  children,
}: {
  nav: NavSection[];
  counts: NavCounts;
  adminName: string;
  initials: string;
  children: React.ReactNode;
}) {
  return (
    <div className="adm adm-frame">
      <AdminMobileHeader nav={nav} counts={counts} initials={initials} brand={<BrandRow />} />

      <aside className="sidebar">
        <div className="sidebar-top">
          <BrandRow />
          <div className="admin-row">
            <div className="admin-info">
              <div className="admin-avatar" aria-hidden="true">{initials}</div>
              <span className="admin-name" title={adminName}>{adminName}</span>
            </div>
          </div>
          <AdminNavGroups nav={nav} counts={counts} />
        </div>

        <form action="/api/auth/signout" method="POST" className="sidebar-foot">
          <button className="sign-out-btn" type="submit">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
            <span>Sign out</span>
          </button>
        </form>
      </aside>

      <div className="main-area">
        <div className="top-bar">
          <AdminBreadcrumb nav={nav} />
          <AdminSearch />
        </div>
        <main className="main-column">{children}</main>
      </div>
    </div>
  );
}

/** Page title block for admin pages (replaces PortalShell's PageHeader under /admin). */
export function AdminPageHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <header className="page-header">
      <div>
        <h1 className="page-title">{title}</h1>
        {subtitle ? <p className="page-subtitle">{subtitle}</p> : null}
      </div>
      {action}
    </header>
  );
}
