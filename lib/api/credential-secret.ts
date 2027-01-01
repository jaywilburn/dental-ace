import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { ApiCredentialMode } from "@prisma/client";

/*
  Client id and secret for the provider certificate API. The secret is shown once
  and only its SHA-256 is stored; 32 random bytes need no salt or slow hash. The
  last 4 characters are kept so an admin can tell two secrets apart.
*/

function sha256(secret: string): Buffer {
  return createHash("sha256").update(secret, "utf8").digest();
}

export function generateCredential(mode: ApiCredentialMode): {
  clientId: string;
  secret: string;
  secretHash: string;
  secretLast4: string;
} {
  const secret = `dacesk_${randomBytes(32).toString("base64url")}`;
  return {
    clientId: `dace_${mode.toLowerCase()}_${randomBytes(12).toString("base64url")}`,
    secret,
    secretHash: sha256(secret).toString("hex"),
    secretLast4: secret.slice(-4),
  };
}

export function secretMatches(secret: string, secretHash: string): boolean {
  const actual = sha256(secret);
  const expected = Buffer.from(secretHash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
