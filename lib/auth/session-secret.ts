import "server-only";

/*
  The one loader for SESSION_SECRET, so new HMAC signers don't each carry their
  own copy of the length check. The older copies in the auth modules stay as they
  are.
*/

export function sessionSecret(): Buffer {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error(
      "SESSION_SECRET must be set to a string of at least 32 characters in .env.local",
    );
  }
  return Buffer.from(secret, "utf8");
}
