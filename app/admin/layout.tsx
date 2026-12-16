import { redirect } from "next/navigation";
import { ConsoleShell, consoleInitials } from "@/components/console/console-shell";
import { navFor } from "@/lib/nav/portal-nav";
import { requireUser } from "@/lib/auth/session";
import { AccessPendingGate } from "@/components/access/access-pending-gate";
import { pendingKindsFor } from "@/lib/auth/access-requests";
import { loadNavCounts } from "@/lib/admin/attention";
import { memberDisplayName } from "@/lib/admin/company-members";
import "../portal-ui.css";

const ADMIN_SEARCH = {
  endpoint: "/api/admin/search",
  placeholder: "Search people, companies, certificates, courses",
  hint: "Search by name, email, company, legacy certificate number or course ID.",
  noMatchHint: "Attendees sometimes use a different email; try a last name.",
};

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireUser();
  const entitled = user.staffRole === "ADMIN";
  if (!entitled) {
    if ((await pendingKindsFor(user.id)).has("ADMIN")) {
      return <AccessPendingGate area="AADB admin" />;
    }
    redirect("/home");
  }

  return (
    <ConsoleShell
      product="admin"
      nav={navFor("admin")}
      counts={await loadNavCounts()}
      userName={memberDisplayName(user)}
      initials={consoleInitials(user)}
      search={ADMIN_SEARCH}
    >
      {children}
    </ConsoleShell>
  );
}
