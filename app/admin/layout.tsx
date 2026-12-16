import { redirect } from "next/navigation";
import { AdminShell } from "@/components/admin/admin-shell";
import { navFor } from "@/lib/nav/portal-nav";
import { requireUser } from "@/lib/auth/session";
import { AccessPendingGate } from "@/components/access/access-pending-gate";
import { pendingKindsFor } from "@/lib/auth/access-requests";
import { loadNavCounts } from "@/lib/admin/attention";
import { memberDisplayName } from "@/lib/admin/company-members";
import "./admin.css";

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
    <AdminShell
      nav={navFor("admin")}
      counts={await loadNavCounts()}
      adminName={memberDisplayName(user)}
      initials={initialsFor(user)}
    >
      {children}
    </AdminShell>
  );
}

function initialsFor(user: { email: string; firstName: string | null; lastName: string | null }): string {
  const fromName = [user.firstName, user.lastName]
    .map((p) => p?.trim()[0]?.toUpperCase() ?? "")
    .join("");
  if (fromName) return fromName;
  const local = user.email.split("@")[0] ?? user.email;
  const parts = local.split(/[._-]/).filter(Boolean).slice(0, 2);
  if (parts.length === 0) return "?";
  return parts.map((p) => p[0]?.toUpperCase() ?? "").join("");
}
