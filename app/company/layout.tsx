import { redirect } from "next/navigation";
import { ConsoleShell } from "@/components/console/console-shell";
import { navFor, otherProductLinks, BACK_TO_HOME } from "@/lib/nav/portal-nav";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { AccessPendingGate } from "@/components/access/access-pending-gate";
import { pendingKindsFor } from "@/lib/auth/access-requests";
import "../portal-ui.css";

/*
  DentalACE provider (company) portal. Guarded by company membership. Rendered
  with the console shell in the gold DentalACE look (Juice company-dashboard
  direction); search covers only this company's courses, events and
  certificate attendees (app/api/company/search). Wizard steps render inside
  the same shell with their forms unchanged.
*/

const COMPANY_SEARCH = {
  endpoint: "/api/company/search",
  placeholder: "Search courses, events, certificate attendees",
  hint: "Search by course title, Course ID, event name, or an attendee's name or email.",
  noMatchHint: "Only your own courses, events and certificates are searched.",
};

export default async function CompanyLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireUser();
  if (!user.companyId) {
    if ((await pendingKindsFor(user.id)).has("COMPANY")) {
      return <AccessPendingGate area="DentalACE" />;
    }
    redirect("/home");
  }

  const company = await prisma.company.findUnique({
    where: { id: user.companyId },
    select: { name: true },
  });

  return (
    <ConsoleShell
      product="company"
      nav={navFor("company")}
      counts={{}}
      userName={company?.name ?? user.email}
      userSubtitle="CE Provider"
      initials={initialsFromName(company?.name ?? user.email)}
      search={COMPANY_SEARCH}
      switchLinks={otherProductLinks(user, "dentalace")}
      homeHref={BACK_TO_HOME.href}
    >
      {children}
    </ConsoleShell>
  );
}

function initialsFromName(input: string): string {
  const parts = input
    .split(/[\s@]+/)
    .filter(Boolean)
    .slice(0, 2);
  if (parts.length === 0) return "?";
  return parts.map((p) => p[0]?.toUpperCase() ?? "").join("");
}
