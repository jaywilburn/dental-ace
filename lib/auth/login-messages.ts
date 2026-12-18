/*
  Banner text for /login and the redirect that lands there after a password is
  saved. Pure (no DB, no server-only) so the page, the set-password route and
  the reset-password route share one definition and it is unit tested.

  Every code a route can redirect with must have a message here. Two did not
  until 2026-12: `set` (so a reviewer who set a password landed on a sign-in
  page that confirmed nothing) and `rate_limited` (so a throttled sign-in
  reloaded the page with no explanation).
*/

export function loginErrorMessage(error: unknown): string | null {
  switch (error) {
    case "missing":
      return "Email and password are required.";
    case "invalid":
      return "Invalid email or password.";
    case "rate_limited":
      return "Too many sign-in attempts. Please wait 15 minutes and try again, or use Forgot your password.";
    case "unverified":
      return "Please confirm your email address before signing in.";
    case "suspended":
      return "This account has been suspended. Contact an administrator.";
    case "verification":
      return "That verification link is invalid or expired. Resend it below.";
    case "noaccount":
      return "No account found. Try creating one.";
    case "forbidden":
      return "You don't have access to that area.";
    case "cert_claim":
      return "That certificate link is invalid or has expired.";
    default:
      return null;
  }
}

export function loginInfoMessage(flags: {
  verified?: unknown;
  resent?: unknown;
  set?: unknown;
  reset?: unknown;
  reset_sent?: unknown;
}): string | null {
  if (flags.verified) return "Your email is confirmed. Please sign in.";
  if (flags.resent) return "Verification email sent. Check your inbox.";
  if (flags.set) return "Your password has been set. Sign in below.";
  if (flags.reset) return "Your password has been reset. Please sign in.";
  if (flags.reset_sent) return "If that email is registered, we've sent a password reset link.";
  return null;
}

/**
 * Where to send someone once their password is saved. Carries the account's
 * email so /login can prefill it: the link was emailed to that address, so the
 * person already knows it, and it is the one thing they most often get wrong.
 */
export function passwordSavedRedirect(kind: "set" | "reset", email: string | null | undefined): string {
  const base = `/login?${kind}=1`;
  return email ? `${base}&email=${encodeURIComponent(email)}` : base;
}

const PLAUSIBLE_EMAIL = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;

/**
 * The ?email= value to prefill on /login, or undefined. It comes from the URL,
 * so anything that is not one ordinary address is dropped rather than shown.
 */
export function loginEmailPrefill(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const email = raw.trim();
  if (!email || email.length > 200 || !PLAUSIBLE_EMAIL.test(email)) return undefined;
  return email;
}
