import { NextResponse } from "next/server";
import { lockedOutText } from "@/lib/attend/lockout";

/*
  JSON responses for the provider certificate API, so every route answers in one
  error shape with one status per code, and nothing is ever cached. The sign-in
  route's errors are the exception: they follow OAuth's flat shape.
*/

export const API_ERRORS = {
  invalid_token: [401, "The access token is missing, expired or revoked. Sign in again."],
  not_found: [404, "No such course or certificate."],
  course_closed: [409, "This course's accreditation has expired."],
  course_not_ready: [409, "This course does not have a valid 5-question quiz yet."],
  quiz_changed: [409, "The quiz has changed. Fetch the course again. No attempt was used."],
  attempts_exhausted: [409, lockedOutText("course")],
  no_certificates_available: [
    409,
    "There are no certificates left. No attempt was used. Send the same request again after a top-up.",
  ],
  attempt_id_reused: [409, "This attempt_id was already used for a different student or course."],
  invalid_request: [422, "Some fields are missing or not valid."],
  rate_limited: [429, "Too many requests. Wait, then try again."],
  server_error: [500, "Something went wrong on our side. It is safe to send the same request again."],
} as const satisfies Record<string, readonly [status: number, message: string]>;

export type ApiErrorCode = keyof typeof API_ERRORS;

/** The sign-in route's codes and their statuses. */
export const SIGN_IN_ERRORS = {
  invalid_request: 400,
  unsupported_grant_type: 400,
  invalid_client: 401,
  rate_limited: 429,
  server_error: 500,
} as const;

export type SignInErrorCode = keyof typeof SIGN_IN_ERRORS;

export function apiJson(body: object, status = 200, headers: Record<string, string> = {}): NextResponse {
  return NextResponse.json(body, { status, headers: { ...headers, "Cache-Control": "no-store" } });
}

/** Retry-After is in whole seconds, and never 0. */
export function retryAfterHeader(retryAfterMs: number): Record<string, string> {
  return { "Retry-After": String(Math.max(1, Math.ceil(retryAfterMs / 1000))) };
}

export function apiError(
  code: ApiErrorCode,
  opts: { message?: string; fields?: Record<string, string[]>; retryAfterMs?: number } = {},
): NextResponse {
  const [status, message] = API_ERRORS[code];
  return apiJson(
    { error: { code, message: opts.message ?? message, ...(opts.fields && { fields: opts.fields }) } },
    status,
    opts.retryAfterMs === undefined ? {} : retryAfterHeader(opts.retryAfterMs),
  );
}
