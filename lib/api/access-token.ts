import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/*
  Stateless, HMAC-signed access token for the provider certificate API. Same
  construction as lib/protrack/cert-claim-token.ts with an "apitoken:"
  domain-separation prefix, so no other token can be used in its place. It
  carries only the credential id and expiry: every request still loads the
  credential, so revoking takes effect on the next call. The clock is injectable
  (nowSeconds) for deterministic tests.
*/

export const API_TOKEN_SECONDS = 3600;

type Payload = { credId: string; exp: number };

function getSecret(): Buffer {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error(
      "SESSION_SECRET must be set to a string of at least 32 characters in .env.local",
    );
  }
  return Buffer.from(secret, "utf8");
}

function hmac(payload: string): string {
  return createHmac("sha256", getSecret()).update(`apitoken:${payload}`).digest("base64url");
}

export function signApiToken(
  credentialId: string,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): string {
  const payload: Payload = { credId: credentialId, exp: nowSeconds + API_TOKEN_SECONDS };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  return `${encoded}.${hmac(encoded)}`;
}

/** Returns the credential id if the token is valid + unexpired, else null. */
export function verifyApiToken(
  token: string,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): string | null {
  const dot = token.indexOf(".");
  if (dot <= 0) return null;
  const encoded = token.slice(0, dot);

  const sigBuf = Buffer.from(token.slice(dot + 1));
  const expectedBuf = Buffer.from(hmac(encoded));
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as Payload;
    if (!payload.credId || !payload.exp) return null;
    if (payload.exp <= nowSeconds) return null;
    return payload.credId;
  } catch {
    return null;
  }
}
