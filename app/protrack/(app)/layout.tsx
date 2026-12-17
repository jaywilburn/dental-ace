import Link from "next/link";
import { ConsoleShell, consoleInitials } from "@/components/console/console-shell";
import { navFor, otherProductLinks, BACK_TO_HOME } from "@/lib/nav/portal-nav";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { licenseTypeShort, stateName } from "@/lib/protrack/reference";
import "../../portal-ui.css";

/*
  ProTrack area. Every signed-in account has ProTrack (Free baseline), so the
  guard is just requireUser(); Pro pages call requireProtrackPro() themselves.
  The (app) route group keeps this guard off the public /signup page.

  Rendered with the console shell (shared with /admin and /board) in the teal
  ProTrack accent, with no search: a licensee's own data is small. The plan
  tag sits where search would be and links to the plan page.
*/
export default async function ProtrackAppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireUser();

  const primary = await prisma.userLicense.findFirst({
    where: { licenseeId: user.id, isPrimary: true },
    select: { state: true, licenseType: true, licenseNumber: true },
  });

  const fullName = user.firstName ? `${user.firstName} ${user.lastName ?? ""}`.trim() : user.email;
  const userName = primary ? `${fullName}, ${licenseTypeShort(primary.licenseType)}` : fullName;
  const planLabel = user.protrackTier === "PRO" ? "Pro plan" : "Free plan";
  const userSubtitle = primary ? `${stateName(primary.state)} · ${planLabel}` : planLabel;

  // Free accounts never see the Pro Features nav section (client feedback,
  // 2026-06). The pages behind it still call requireProtrackPro() themselves,
  // so a typed-in URL gets the upgrade redirect, not the feature.
  const nav =
    user.protrackTier === "PRO"
      ? navFor("protrack")
      : navFor("protrack").filter((section) => section.label !== "Pro Features");

  return (
    <ConsoleShell
      product="protrack"
      nav={nav}
      counts={{}}
      userName={userName}
      userSubtitle={userSubtitle}
      initials={consoleInitials(user)}
      topBarExtra={
        <Link href="/protrack/upgrade" className="plan-pill">
          {planLabel}
        </Link>
      }
      switchLinks={otherProductLinks(user, "protrack")}
      homeHref={BACK_TO_HOME.href}
    >
      {children}
    </ConsoleShell>
  );
}
