/*
  The reference code on the error pages (app/error.tsx, each console area's
  error.tsx, app/global-error.tsx).

  Next attaches a short `digest` to every error thrown on the server and
  writes the same value to the server log, so a visitor who quotes it gives
  us something to look up. The real error message is never shown to anyone.
*/
export const SUPPORT_EMAIL = "info@dentalace.org";

/** A short plain token: Next's digest is a number, sometimes with "@E123". */
const REFERENCE = /^[A-Za-z0-9_@.:-]{4,64}$/;

/** The digest if it is fit to print and to put in a link, otherwise null. */
export function errorReference(digest: unknown): string | null {
  if (typeof digest !== "string") return null;
  const trimmed = digest.trim();
  return REFERENCE.test(trimmed) ? trimmed : null;
}

/** A mailto link to AADB that carries the reference in the subject line. */
export function supportMailto(reference: string | null): string {
  if (!reference) return `mailto:${SUPPORT_EMAIL}`;
  return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`Error reference ${reference}`)}`;
}
