import "server-only";
import type { NextResponse } from "next/server";
import type { ApiCredentialMode } from "@prisma/client";
import { signApiToken, verifyApiToken, API_TOKEN_SECONDS } from "@/lib/api/access-token";
import { secretMatches } from "@/lib/api/credential-secret";
import { apiError, apiJson, retryAfterHeader } from "@/lib/api/respond";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { rateLimitKeyFromHeaders } from "@/lib/verify/rate-limit";

/*
  Who is calling the provider certificate API. Sign-in trades a client id and
  secret for a one-hour token (OAuth 2.0 client credentials); withApiCaller is
  the gate every other route goes through. The company always comes from the
  credential row, never from the request, and the row is loaded on every call so
  revoking takes effect at once.
*/

const SIGN_IN_LIMIT = { limit: 20, windowMs: 10 * 60 * 1000 };
const CALL_LIMIT = { limit: 120, windowMs: 60 * 1000 };

// Compared against when the client id is unknown, so that answer takes as long
// as a wrong secret and timing does not reveal which ids exist.
const DUMMY_SECRET_HASH = "0".repeat(64);

// Control characters and lone surrogates. Postgres rejects NUL outright, and
// none of these can be part of a credential we issued.
const UNSTORABLE = /[\p{Cc}\p{Cs}]/u;

export type ApiCaller = { credentialId: string; companyId: string; mode: ApiCredentialMode };

// Only the error's name is logged. A message can quote request data (Prisma's
// do, including secrets and student emails), and so can a stack or the body.
function logFailure(label: string, err: unknown): void {
  console.error(label, err instanceof Error ? err.name : typeof err);
}

/** OAuth 2.0 error shape, used by the sign-in route only. */
function oauthError(error: string, status: number, headers?: Record<string, string>): NextResponse {
  return apiJson({ error }, status, headers);
}

async function readFields(request: Request): Promise<Record<string, unknown> | null> {
  const text = await request.text();
  const type = request.headers.get("content-type")?.toLowerCase() ?? "";
  if (type.includes("application/x-www-form-urlencoded")) {
    return Object.fromEntries(new URLSearchParams(text));
  }
  try {
    const body: unknown = JSON.parse(text);
    return typeof body === "object" && body !== null ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function isCredentialField(value: unknown): value is string {
  return typeof value === "string" && value !== "" && !UNSTORABLE.test(value);
}

export async function signInWithClientCredentials(request: Request): Promise<NextResponse> {
  try {
    const ip = rateLimitKeyFromHeaders(request.headers);
    const limited = rateLimit(`api-token:${ip}`, SIGN_IN_LIMIT);
    if (!limited.ok) {
      return oauthError("rate_limited", 429, retryAfterHeader(limited.retryAfterMs));
    }

    const fields = await readFields(request);
    if (!fields || typeof fields.grant_type !== "string" || fields.grant_type === "") {
      return oauthError("invalid_request", 400);
    }
    if (fields.grant_type !== "client_credentials") return oauthError("unsupported_grant_type", 400);
    const { client_id: clientId, client_secret: secret } = fields;
    if (!isCredentialField(clientId) || !isCredentialField(secret)) {
      return oauthError("invalid_request", 400);
    }

    const credential = await prisma.apiCredential.findUnique({
      where: { clientId },
      select: { id: true, secretHash: true, revokedAt: true },
    });
    const matches = secretMatches(secret, credential?.secretHash ?? DUMMY_SECRET_HASH);
    if (!credential || !matches || credential.revokedAt) return oauthError("invalid_client", 401);

    // Shown to admins only. A failed write must not turn a valid sign-in into
    // an error.
    await prisma.apiCredential
      .update({ where: { id: credential.id }, data: { lastUsedAt: new Date() } })
      .catch((err) => logFailure("[api] could not record last use", err));

    return apiJson({
      access_token: signApiToken(credential.id),
      token_type: "Bearer",
      expires_in: API_TOKEN_SECONDS,
    });
  } catch (err) {
    logFailure("[api] sign-in failed", err);
    return oauthError("server_error", 500);
  }
}

export async function withApiCaller(
  request: Request,
  handler: (caller: ApiCaller) => Promise<NextResponse>,
): Promise<NextResponse> {
  let test = false; // unknown until the credential is loaded
  try {
    const token = /^Bearer +(\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
    const credentialId = token ? verifyApiToken(token) : null;
    if (!credentialId) return apiError("invalid_token");

    const credential = await prisma.apiCredential.findUnique({
      where: { id: credentialId },
      select: { id: true, companyId: true, mode: true, revokedAt: true },
    });
    if (!credential || credential.revokedAt) return apiError("invalid_token");
    test = credential.mode === "TEST";

    const limited = rateLimit(`api-call:${credential.id}`, CALL_LIMIT);
    if (!limited.ok) return apiError("rate_limited", { retryAfterMs: limited.retryAfterMs, test });

    return await handler({
      credentialId: credential.id,
      companyId: credential.companyId,
      mode: credential.mode,
    });
  } catch (err) {
    logFailure("[api] request failed", err);
    return apiError("server_error", { test });
  }
}
