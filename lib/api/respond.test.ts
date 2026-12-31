import { describe, expect, it } from "vitest";
import { apiError, apiJson, type ApiErrorCode } from "@/lib/api/respond";
import { lockedOutText } from "@/lib/attend/lockout";

describe("apiJson", () => {
  it("is never cached, whatever headers are passed", async () => {
    const res = apiJson({ a: 1 }, 201, { "X-Extra": "y", "Cache-Control": "public" });
    expect(res.status).toBe(201);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-extra")).toBe("y");
    expect(await res.json()).toEqual({ a: 1 });
  });
});

describe("apiError", () => {
  const statuses: Record<ApiErrorCode, number> = {
    invalid_token: 401,
    not_found: 404,
    course_closed: 409,
    course_not_ready: 409,
    quiz_changed: 409,
    attempts_exhausted: 409,
    no_certificates_available: 409,
    attempt_id_reused: 409,
    invalid_request: 422,
    rate_limited: 429,
    server_error: 500,
  };

  it("has a status and a message without em dashes for every code", async () => {
    for (const [code, status] of Object.entries(statuses) as [ApiErrorCode, number][]) {
      const res = apiError(code);
      const body = await res.json();
      expect(res.status).toBe(status);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(body).toEqual({ error: { code, message: expect.any(String) } });
      expect(body.error.message).not.toBe("");
      expect(body.error.message).not.toContain("—");
    }
  });

  it("uses the course lockout text and the retry-safe server message", async () => {
    expect((await apiError("attempts_exhausted").json()).error.message).toBe(lockedOutText("course"));
    expect((await apiError("server_error").json()).error.message).toBe(
      "Something went wrong on our side. It is safe to send the same request again.",
    );
  });

  it("carries a custom message, fields and the test flag", async () => {
    const res = apiError("invalid_request", { message: "Nope.", fields: { name: ["Required"] }, test: true });
    expect(await res.json()).toEqual({
      error: { code: "invalid_request", message: "Nope.", fields: { name: ["Required"] } },
      test: true,
    });
  });

  it("sends Retry-After in whole seconds, at least 1", () => {
    expect(apiError("rate_limited", { retryAfterMs: 1500 }).headers.get("retry-after")).toBe("2");
    expect(apiError("rate_limited", { retryAfterMs: 0 }).headers.get("retry-after")).toBe("1");
    expect(apiError("not_found").headers.get("retry-after")).toBeNull();
  });
});
