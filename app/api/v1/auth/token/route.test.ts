import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

beforeAll(() => {
  process.env.SESSION_SECRET = "test-secret-test-secret-test-secret-1234";
});

const { findUnique, update } = vi.hoisted(() => ({ findUnique: vi.fn(), update: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { apiCredential: { findUnique, update } } }));

import { POST } from "@/app/api/v1/auth/token/route";
import { verifyApiToken } from "@/lib/api/access-token";
import { generateCredential } from "@/lib/api/credential-secret";
import { __resetRateLimit } from "@/lib/rate-limit";

const credential = generateCredential("LIVE");
const row = { id: "cred-1", secretHash: credential.secretHash, revokedAt: null };
const good = {
  grant_type: "client_credentials",
  client_id: credential.clientId,
  client_secret: credential.secret,
};

function send(body: string, contentType = "application/json", ip = "203.0.113.7") {
  return POST(
    new Request("http://localhost:3000/api/v1/auth/token", {
      method: "POST",
      headers: { "content-type": contentType, "x-vercel-forwarded-for": ip },
      body,
    }),
  );
}
const call = (fields: Record<string, unknown> = good) => send(JSON.stringify(fields));

beforeEach(() => {
  findUnique.mockImplementation(async ({ where }) => (where.clientId === credential.clientId ? row : null));
  update.mockResolvedValue({});
});

afterEach(() => {
  vi.resetAllMocks();
  vi.restoreAllMocks();
  __resetRateLimit();
});

describe("POST /api/v1/auth/token", () => {
  it("returns a bearer token for JSON", async () => {
    const res = await call();
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(body).toEqual({ access_token: expect.any(String), token_type: "Bearer", expires_in: 3600 });
    expect(verifyApiToken(body.access_token)).toBe("cred-1");
  });

  it("accepts a form-encoded body", async () => {
    const res = await send(new URLSearchParams(good).toString(), "application/x-www-form-urlencoded;charset=UTF-8");
    expect(res.status).toBe(200);
    expect(verifyApiToken((await res.json()).access_token)).toBe("cred-1");
  });

  it("gives the same 401 for an unknown id, a wrong secret and a revoked credential", async () => {
    const unknown = await call({ ...good, client_id: "dace_live_nobody" });
    const wrong = await call({ ...good, client_secret: "dacesk_wrong" });
    findUnique.mockResolvedValue({ ...row, revokedAt: new Date() });
    const revoked = await call();
    for (const res of [unknown, wrong, revoked]) {
      expect(res.status).toBe(401);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(await res.json()).toEqual({ error: "invalid_client" });
    }
  });

  it("rejects another grant type", async () => {
    const res = await call({ ...good, grant_type: "password" });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "unsupported_grant_type" });
  });

  it("rejects a missing secret and a non-JSON body", async () => {
    const results = [
      await call({ grant_type: good.grant_type, client_id: good.client_id }),
      await call({ client_id: good.client_id, client_secret: good.client_secret }),
      await send("not json"),
      await send("null"),
      await send("[]"),
    ];
    for (const res of results) {
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "invalid_request" });
    }
    expect(findUnique).not.toHaveBeenCalled();
  });

  it("never sends a non-string or a control character to the database", async () => {
    const results = [
      await call({ ...good, client_id: 42 }),
      await call({ ...good, client_id: { contains: "dace" } }),
      await call({ ...good, client_secret: ["a"] }),
      await call({ ...good, client_id: "dace\u0000" }),
      await call({ ...good, client_secret: "dacesk\n" }),
      await call({ ...good, client_id: "dace\ud800" }),
      await send("grant_type=client_credentials&client_id=a%00&client_secret=b", "application/x-www-form-urlencoded"),
    ];
    for (const res of results) {
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "invalid_request" });
    }
    expect(findUnique).not.toHaveBeenCalled();
  });

  it("stamps lastUsedAt on success only", async () => {
    await call({ ...good, client_secret: "dacesk_wrong" });
    expect(update).not.toHaveBeenCalled();
    await call();
    expect(update).toHaveBeenCalledExactlyOnceWith({
      where: { id: "cred-1" },
      data: { lastUsedAt: expect.any(Date) },
    });
  });

  it("still signs in when the lastUsedAt stamp fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    update.mockRejectedValue(new Error("write failed"));
    expect((await call()).status).toBe(200);
  });

  it("limits sign-ins by IP", async () => {
    for (let i = 0; i < 20; i++) expect((await call()).status).toBe(200);
    const res = await call();
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThanOrEqual(1);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ error: "rate_limited" });
    expect((await send(JSON.stringify(good), "application/json", "203.0.113.8")).status).toBe(200);
  });

  it("answers a flat server_error and logs no request data", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    findUnique.mockRejectedValue(new TypeError(`bad value ${credential.secret}`));
    const res = await call();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "server_error" });
    // The error's name and where it came from (lib/api/log-failure.ts).
    expect(log.mock.calls).toEqual([["[api] sign-in failed", expect.stringMatching(/^TypeError at \S+$/)]]);
    expect(JSON.stringify(log.mock.calls)).not.toContain(credential.secret);
  });
});
