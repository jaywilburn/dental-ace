import { redirect } from "next/navigation";
import { ConsoleShell } from "@/components/console/console-shell";
import { navFor } from "@/lib/nav/portal-nav";
import { requireUser } from "@/lib/auth/session";
import { AccessPendingGate } from "@/components/access/access-pending-gate";
import { pendingKindsFor } from "@/lib/auth/access-requests";
import { loadReviewerNavCounts } from "@/lib/reviewer/queue";
import { REQUIRED_APPROVALS } from "@/lib/reviewer/committee-rules";
import "../portal-ui.css";

/*
  AADB reviewer area (REVIEWER or ADMIN). Rendered with the console shell in
  the gold DentalACE look (Juice review-queue direction). The Review Queue
  badge counts pending items still waiting for this reviewer's vote
  (lib/reviewer/queue.ts); search finds pending and decided applications and
  events (app/api/reviewer/search).
*/

const REVIEWER_SEARCH = {
  endpoint: "/api/reviewer/search",
  placeholder: "Search company, course title or course ID",
  hint: "Search pending and decided items by company, course or event title, Course ID or Event ID.",
};

export default async function ReviewerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireUser();
  const entitled = user.staffRole === "REVIEWER" || user.staffRole === "ADMIN";
  if (!entitled) {
    if ((await pendingKindsFor(user.id)).has("REVIEWER")) {
      return <AccessPendingGate area="the review queue" />;
    }
    redirect("/home");
  }

  return (
    <ConsoleShell
      product="reviewer"
      nav={navFor("reviewer")}
      counts={await loadReviewerNavCounts(user)}
      userName={user.email}
      userSubtitle={user.staffRole === "ADMIN" ? "AADB Admin" : "AADB Reviewer"}
      initials={initialsFromEmail(user.email)}
      search={REVIEWER_SEARCH}
      sidebarNote={
        <>
          <strong>Committee rule</strong>
          {REQUIRED_APPROVALS} different reviewer approvals accredit an item. 1 rejection decides it.
        </>
      }
    >
      {children}
    </ConsoleShell>
  );
}

function initialsFromEmail(email: string): string {
  const local = email.split("@")[0] ?? email;
  const parts = local.split(/[._-]/).filter(Boolean).slice(0, 2);
  if (parts.length === 0) return "?";
  return parts.map((p) => p[0]?.toUpperCase() ?? "").join("");
}
