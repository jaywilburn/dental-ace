import "server-only";
import { prisma } from "@/lib/prisma";
import { verifySetPasswordToken } from "@/lib/auth/set-password-token";
import { verifyResetPasswordToken } from "@/lib/auth/reset-password-token";

/*
  What the /set-password and /reset-password pages need to know about the link
  they were opened with: is it still good, and whose account is it.

  The pages show the email so the person knows which address to sign in with,
  and post it in a username field so a password manager saves the new password
  against the right login. Before 2026-12 the page showed neither, and a link
  that had already expired only said so after the person typed a password.

  Returns null for a link that is invalid, expired or of the other kind. The
  token is verified before the database is touched, so a garbage token costs
  no query. A failed lookup still returns the link as valid (email null): the
  routes that save the password do not need this lookup, so it must not be
  able to block them.
*/
export type PasswordLink = { email: string | null };

export async function resolvePasswordLink(
  kind: "set" | "reset",
  token: string,
): Promise<PasswordLink | null> {
  const userId = kind === "set" ? verifySetPasswordToken(token) : verifyResetPasswordToken(token);
  if (!userId) return null;

  try {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
    return { email: user?.email ?? null };
  } catch (err) {
    console.error("[password-link] account lookup failed", err);
    return { email: null };
  }
}
