import { redirect } from "next/navigation";
import { ConsoleShell, consoleInitials } from "@/components/console/console-shell";
import { navFor, otherProductLinks, BACK_TO_HOME } from "@/lib/nav/portal-nav";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { AccessPendingGate } from "@/components/access/access-pending-gate";
import { pendingKindsFor } from "@/lib/auth/access-requests";
import { loadBoardNavCounts } from "@/lib/board/attention";
import "../portal-ui.css";

/*
  Verify (state-board) portal. Guarded by verifyAccess or ADMIN staff role.
  The URL segment is /board to match the role-named convention of the other
  portals (/admin, /reviewer, /company); the product name in the shell is
  "Verify". Rendered with the console shell (shared with /admin) in its blue
  Verify accent; search covers only this board's state and audits.
*/

const BOARD_SEARCH = {
  endpoint: "/api/board/search",
  placeholder: "Search licensees, license numbers, audits",
  hint: "Search by licensee name, email, license number, audit code or audit name.",
  noMatchHint: "Only licensees in your state are searched; try the license number.",
};

export default async function BoardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireUser();
  const entitled = user.verifyAccess || user.staffRole === "ADMIN";
  if (!entitled) {
    if ((await pendingKindsFor(user.id)).has("BOARD")) {
      return <AccessPendingGate area="Verify" />;
    }
    redirect("/home");
  }
  if (!user.boardId) redirect("/signup/board");

  const board = await prisma.board.findUnique({ where: { id: user.boardId } });
  if (!board) redirect("/signup/board");

  const fullName = user.firstName ? `${user.firstName} ${user.lastName ?? ""}`.trim() : user.email;

  return (
    <ConsoleShell
      product="verify"
      nav={navFor("board")}
      counts={await loadBoardNavCounts(board.id)}
      userName={fullName}
      userSubtitle={board.name}
      initials={consoleInitials(user)}
      search={BOARD_SEARCH}
      switchLinks={otherProductLinks(user, "verify")}
      homeHref={BACK_TO_HOME.href}
    >
      {children}
    </ConsoleShell>
  );
}
