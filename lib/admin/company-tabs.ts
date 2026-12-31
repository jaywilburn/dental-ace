/*
  Tabs on /admin/companies/[id] (pure).

  The server actions on that page redirect back with ?ok=<code> (and #courses
  for course actions) and were written before tabs existed. Rather than
  change every action, the page picks the tab from the ok code, so an admin
  always lands on the tab where they just acted. An explicit ?tab= wins.
*/

export const COMPANY_TABS = ["overview", "courses", "events", "billing", "settings"] as const;
export type CompanyTab = (typeof COMPANY_TABS)[number];

export const COMPANY_TAB_LABEL: Record<CompanyTab, string> = {
  overview: "Overview",
  courses: "Courses",
  events: "Event surveys",
  billing: "Balances & billing",
  settings: "Settings",
};

const TAB_FOR_OK: Record<string, CompanyTab> = {
  "course-added": "courses",
  "course-renamed": "courses",
  "course-details": "courses",
  "course-retired": "courses",
  "draft-discarded": "courses",
  credits: "billing",
  balance: "billing",
  feature: "settings",
  renamed: "settings",
  "api-revoked": "settings",
};

function isTab(v: string | undefined): v is CompanyTab {
  return (COMPANY_TABS as readonly string[]).includes(v ?? "");
}

/**
 * The tab to show. `eventsVisible` is false when the company has no surveys
 * and the feature is off; that tab is hidden, so it falls back to Overview.
 */
export function resolveCompanyTab(
  params: { tab?: string; ok?: string },
  eventsVisible: boolean,
): CompanyTab {
  const wanted = isTab(params.tab) ? params.tab : params.ok ? TAB_FOR_OK[params.ok] : undefined;
  if (!wanted || (wanted === "events" && !eventsVisible)) return "overview";
  return wanted;
}

export function visibleCompanyTabs(eventsVisible: boolean): CompanyTab[] {
  return COMPANY_TABS.filter((t) => t !== "events" || eventsVisible);
}

export function companyTabHref(companyId: string, tab: CompanyTab): string {
  return tab === "overview" ? `/admin/companies/${companyId}` : `/admin/companies/${companyId}?tab=${tab}`;
}

const OK_MESSAGE: Record<string, string> = {
  renamed: "Company name updated.",
  "course-renamed": "Course title updated.",
  "course-added": "Course added. It is on the company's dashboard now, with its attendee link, QR code and approval letter.",
  "draft-discarded": "Draft discarded.",
  "course-details": "Course details updated. The approval letter has been regenerated.",
  "course-retired": "Course retired. It no longer appears for this company; its certificates stay valid in ProTrack and Verify.",
  credits: "Application credits updated.",
  balance: "Certificate balance updated.",
  "api-revoked": "Access revoked. It stopped working immediately.",
};

/**
 * Banner text after an action. The feature toggle names the feature and its
 * new state, so the caller passes them in; unknown codes get a generic line.
 */
export function companyOkMessage(ok: string, feature?: { title: string; on: boolean }): string {
  if (ok === "feature" && feature) return `${feature.title} ${feature.on ? "turned on" : "turned off"} for this company.`;
  return OK_MESSAGE[ok] ?? "Change saved.";
}

/** How the certificate balance tile reads, from worst to fine. */
export function certBalanceState(certBalance: number, alertThreshold: number): "empty" | "low" | "ok" {
  if (certBalance <= 0) return "empty";
  if (certBalance <= alertThreshold) return "low";
  return "ok";
}
