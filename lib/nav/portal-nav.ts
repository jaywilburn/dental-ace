/*
  Sidebar navigation per feature area. Hrefs reflect the real routes that exist
  or are wired up. Items that need conditional visibility (e.g. Events when the
  company has at least one live-event course) get rendered or hidden in the
  layout, not removed from the catalog here.
*/

export type PortalArea = "company" | "reviewer" | "admin" | "protrack" | "board";

export type NavItem = {
  label: string;
  href: string;
  icon: string;
  // External/static assets (e.g. a downloadable PDF) open in a new tab via a
  // plain anchor instead of client-side <Link> navigation.
  external?: boolean;
  /** Which count the console shell shows as a badge beside this item. */
  badgeKey?: NavBadgeKey;
  /**
   * Let a portal's first item also claim the pages below it. The first item
   * normally matches only its own URL so an unlisted page does not light up the
   * dashboard; the review queue opts in because /reviewer/{id} and
   * /reviewer/events/{id} are its detail pages.
   */
  matchChildren?: boolean;
  /**
   * Other path prefixes this item owns, for detail pages that live outside its
   * own URL: /admin/courses/{id}/quiz belongs to Companies, and
   * /company/applications/{id} to My Courses. The longest matching prefix wins,
   * so /company/applications/new still lights up New Application.
   */
  alsoOwns?: string[];
};

/** Counts the console shell can show beside a nav item (loadNavCounts / loadBoardNavCounts). */
export type NavBadgeKey =
  | "lockedAttendees"
  | "accessRequests"
  | "blockedLinks"
  | "newLeads"
  | "openDeficiencies"
  | "noticesToSend"
  | "reviewWaiting";
export type NavCounts = Partial<Record<NavBadgeKey, number>>;

export type NavSection = {
  label?: string;
  items: NavItem[];
};

export const portalNav: Record<PortalArea, NavSection[]> = {
  // DentalACE provider and reviewer areas: console shell, gold admin look
  // (components/console/console-shell.tsx, products "company" / "reviewer").
  // Every group is labeled and every label is Title Case and short enough to fit
  // on one line, matching the admin sidebar. The worksheet PDF sits in its own
  // Resources group so the one link that leaves the app is set apart.
  company: [
    {
      label: "Accreditation",
      items: [
        { label: "Dashboard", href: "/company", icon: "" },
        { label: "New Application", href: "/company/applications/new", icon: "" },
        { label: "My Courses", href: "/company/courses", icon: "", alsoOwns: ["/company/applications"] },
        { label: "Events", href: "/company/events", icon: "" },
        { label: "Certificate Log", href: "/company/certificates", icon: "" },
      ],
    },
    {
      label: "Billing",
      items: [
        { label: "Buy Credits", href: "/company/buy/credits", icon: "" },
        { label: "Buy Certificates", href: "/company/buy/certs", icon: "" },
        { label: "Billing History", href: "/company/billing", icon: "" },
      ],
    },
    {
      label: "Resources",
      items: [
        {
          label: "Application Worksheet",
          href: "/application-overview.pdf",
          icon: "",
          external: true,
        },
      ],
    },
  ],
  reviewer: [
    {
      label: "Accreditation",
      items: [
        { label: "Review Queue", href: "/reviewer", icon: "", badgeKey: "reviewWaiting", matchChildren: true },
        { label: "Approved", href: "/reviewer/approved", icon: "" },
        { label: "Rejected", href: "/reviewer/rejected", icon: "" },
      ],
    },
  ],
  // Admin. Rendered by components/console/console-shell.tsx;
  // icons are unused there. badgeKey names a count from loadNavCounts
  // (lib/admin/attention.ts) shown beside the item when it is above zero.
  admin: [
    {
      label: "Today",
      items: [{ label: "Dashboard", href: "/admin", icon: "📊" }],
    },
    {
      label: "Support",
      items: [
        { label: "Users", href: "/admin/users", icon: "👥" },
        { label: "Certificates", href: "/admin/certificates", icon: "📜" },
        { label: "Locked Attendees", href: "/admin/attempts", icon: "🔁", badgeKey: "lockedAttendees" },
      ],
    },
    {
      label: "Providers",
      items: [
        { label: "Companies", href: "/admin/companies", icon: "🏢", badgeKey: "blockedLinks", alsoOwns: ["/admin/courses"] },
        { label: "ProTrack Pro", href: "/admin/protrack-pro", icon: "💳" },
      ],
    },
    {
      label: "Governance",
      items: [
        { label: "Access Requests", href: "/admin/access-requests", icon: "🔑", badgeKey: "accessRequests" },
        { label: "Leads", href: "/admin/leads", icon: "📨", badgeKey: "newLeads" },
        { label: "Audit Log", href: "/admin/audit", icon: "🧾" },
        { label: "Settings", href: "/admin/settings", icon: "⚙️" },
      ],
    },
  ],
  // Verify (Phase 3, state-board portal), rendered by the console shell like
  // admin. Marketing/branding says "Verify"; the
  // URL segment is /board to match the role-named convention of the other
  // portals (/admin, /reviewer, /company).
  board: [
    {
      label: "Audits",
      items: [
        { label: "Overview", href: "/board", icon: "📊" },
        { label: "Licensees", href: "/board/licensees", icon: "👥" },
        { label: "Audit History", href: "/board/audits", icon: "📋" },
        { label: "Run Audit", href: "/board/audits/new", icon: "🎲" },
      ],
    },
    {
      label: "Compliance",
      items: [
        { label: "Deficiencies", href: "/board/deficiencies", icon: "⚠️", badgeKey: "openDeficiencies" },
        { label: "Notices", href: "/board/notices", icon: "✉️", badgeKey: "noticesToSend" },
      ],
    },
    {
      label: "Configure",
      items: [
        { label: "Settings", href: "/board/settings", icon: "⚙️" },
      ],
    },
  ],
  // ProTrack. "Pro Features" items redirect FREE accounts to the upgrade page
  // server-side (lib/protrack/require-pro.ts); the lock treatment is cosmetic.
  // Multi-State lives under "My CE" because it is a Free-tier feature (client
  // June 2026) and the layout hides the entire "Pro Features" section for Free.
  protrack: [
    {
      label: "My CE",
      items: [
        { label: "CE Dashboard", href: "/protrack", icon: "📊" },
        { label: "My Certificates", href: "/protrack/certificates", icon: "📜" },
        { label: "Upload Certificate", href: "/protrack/upload", icon: "⬆️" },
        { label: "Multi-State", href: "/protrack/multistate", icon: "🌐" },
        { label: "State Requirements", href: "/protrack/states", icon: "🗺️" },
      ],
    },
    {
      label: "Pro Features",
      items: [
        { label: "Reminders", href: "/protrack/reminders", icon: "🔔" },
        { label: "Export Report", href: "/protrack/export", icon: "📤" },
      ],
    },
  ],
};

export function navFor(area: PortalArea): NavSection[] {
  return portalNav[area];
}

/*
  Cross-product switching shown in the sidebar footer (above Sign Out) on the
  product portals. There are three products — DentalACE, ProTrack, Verify — and
  an account can hold more than one. From inside one product we surface links to
  the OTHER products the account is entitled to, plus a "Back to Home" link to
  the hub. Staff areas (Reviewer, Admin) are not products and don't appear here.
*/
export type ProductKey = "dentalace" | "protrack" | "verify";

type ProductEntry = NavItem & { key: ProductKey };

const PRODUCTS: ProductEntry[] = [
  { key: "dentalace", label: "DentalACE", href: "/company", icon: "🎓" },
  { key: "protrack", label: "ProTrack", href: "/protrack", icon: "📊" },
  { key: "verify", label: "Verify", href: "/board", icon: "🏛" },
];

/** The home hub. Lives above Sign Out on every product portal. */
export const BACK_TO_HOME: NavItem = { label: "Back to Home", href: "/home", icon: "←" };

/**
 * The OTHER products this account can open, excluding the one it's currently in.
 * Entitlements: DentalACE needs a company, ProTrack is the baseline every
 * account has, Verify needs verify_access (granted at /signup/board or by admin).
 */
export function otherProductLinks(
  user: { companyId: string | null; verifyAccess: boolean },
  current: ProductKey,
): NavItem[] {
  return PRODUCTS.filter((p) => p.key !== current)
    .filter((p) => {
      switch (p.key) {
        case "dentalace":
          return user.companyId != null;
        case "protrack":
          return true;
        case "verify":
          return user.verifyAccess;
      }
    })
    .map(({ label, href, icon }) => ({ label, href, icon }));
}
