import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

beforeAll(() => {
  process.env.SESSION_SECRET = "test-secret-test-secret-test-secret-1234";
});

const { findUnique } = vi.hoisted(() => ({ findUnique: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { apiCredential: { findUnique } } }));

import { signApiToken } from "@/lib/api/access-token";
import { withApiCaller } from "@/lib/api/authenticate";
import { apiJson } from "@/lib/api/respond";
import { __resetRateLimit } from "@/lib/rate-limit";

const row = { id: "cred-1", companyId: "company-1", mode: "LIVE", revokedAt: null };
const handler = vi.fn();

function call(authorization: string | null = `Bearer ${signApiToken("cred-1")}`) {
  const request = new Request("http://localhost:3000/api/v1/courses/x?company_id=company-2", {
    headers: authorization === null ? {} : { authorization },
  });
  return withApiCaller(request, handler);
}

async function expectInvalidToken(res: Response) {
  expect(res.status).toBe(401);
  expect(res.headers.get("cache-control")).toBe("no-store");
  expect((await res.json()).error.code).toBe("invalid_token");
}

beforeEach(() => {
  findUnique.mockResolvedValue(row);
  handler.mockImplementation(async () => apiJson({ ok: true }));
});

afterEach(() => {
  vi.resetAllMocks();
  vi.restoreAllMocks();
  __resetRateLimit();
});

describe("withApiCaller", () => {
  it("401 without a header, with a malformed one, and with an expired token", async () => {
    const token = signApiToken("cred-1");
    const expired = signApiToken("cred-1", Math.floor(Date.now() / 1000) - 3601);
    for (const header of [null, "", "Bearer", token, `Basic ${token}`, `Bearer ${token} x`, "Bearer nonsense", `Bearer ${expired}`]) {
      await expectInvalidToken(await call(header));
    }
    expect(findUnique).not.toHaveBeenCalled();
    expect(handler).not.toHaveBeenCalled();
  });

  it("401 on the next call after the credential is revoked", async () => {
    expect((await call()).status).toBe(200);
    findUnique.mockResolvedValue({ ...row, revokedAt: new Date() });
    await expectInvalidToken(await call());
    expect(handler).toHaveBeenCalledOnce();
  });

  it("401 when the credential row no longer exists", async () => {
    findUnique.mockResolvedValue(null);
    await expectInvalidToken(await call());
    expect(handler).not.toHaveBeenCalled();
  });

  it("takes companyId from the credential row", async () => {
    const res = await call();
    expect(await res.json()).toEqual({ ok: true });
    expect(findUnique.mock.calls[0]![0].where).toEqual({ id: "cred-1" });
    expect(handler).toHaveBeenCalledWith({ credentialId: "cred-1", companyId: "company-1", mode: "LIVE" });
  });

  it("429 on the 121st call in a minute, with Retry-After", async () => {
    for (let i = 0; i < 120; i++) expect((await call()).status).toBe(200);
    const res = await call();
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThanOrEqual(1);
    const body = await res.json();
    expect(body.error.code).toBe("rate_limited");
    expect(body).not.toHaveProperty("test");
    expect(handler).toHaveBeenCalledTimes(120);
  });

  it("marks its own 429 and 500 as test for a TEST caller", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    findUnique.mockResolvedValue({ ...row, mode: "TEST" });
    handler.mockRejectedValueOnce(new Error("boom"));
    expect((await (await call()).json()).test).toBe(true);
    for (let i = 1; i < 120; i++) await call();
    const limited = await call();
    expect(limited.status).toBe(429);
    expect((await limited.json()).test).toBe(true);
    // Marking the body keeps the rest of the response.
    expect(limited.headers.get("retry-after")).not.toBeNull();
    expect(limited.headers.get("cache-control")).toBe("no-store");
  });

  it("turns a thrown error into a JSON 500 server_error and logs no request data", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    handler.mockRejectedValue(new RangeError("Invalid value for attendeeEmail: student@example.com"));
    const res = await call();
    expect(res.status).toBe(500);
    expect((await res.json()).error.code).toBe("server_error");
    expect(log.mock.calls).toEqual([["[api] request failed", expect.stringMatching(/^RangeError at \S+$/)]]);
    expect(JSON.stringify(log.mock.calls)).not.toContain("student@example.com");

    findUnique.mockRejectedValue("down");
    expect((await call()).status).toBe(500);
    expect(log.mock.calls[1]).toEqual(["[api] request failed", "string"]);
  });
});
