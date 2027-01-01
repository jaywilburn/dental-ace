/*
  Rate limits of the provider certificate API. Kept apart from authenticate.ts so
  that the published documentation (lib/api/openapi.ts) quotes the real numbers
  without loading the database client.
*/

/** For each IP address. */
export const SIGN_IN_LIMIT = { limit: 20, windowMs: 10 * 60 * 1000 };
/** For each credential. */
export const CALL_LIMIT = { limit: 120, windowMs: 60 * 1000 };
