import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

beforeAll(() => {
  process.env.SESSION_SECRET = "test-secret-test-secret-test-secret-1234";
  process.env.NEXT_PUBLIC_SUPABASE_URL = "http://supabase.test";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
});

const { signInWithPassword, findUnique, update } = vi.hoisted(() => ({
  signInWithPassword: vi.fn(),
  findUnique: vi.fn(),
  update: vi.fn(),
}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({ auth: { signInWithPassword } }),
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "203.0.113.7" }),
}));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique, update } } }));

import { POST } from "@/app/api/auth/signin/route";
import { __resetRateLimit } from "@/lib/rate-limit";

const reviewer = {
  id: "user-1",
  emailVerifiedAt: new Date("2026-07-13"),
  disabledAt: null,
  staffRole: "REVIEWER",
  companyId: null,
  verifyAccess: false,
};

function call(email = "frank@example.com", password = "correct horse battery") {
  const body = new FormData();
  body.set("email", email);
  body.set("password", password);
  return POST(new NextRequest("http://localhost:3000/api/auth/signin", { method: "POST", body }));
}

afterEach(() => {
  vi.clearAllMocks();
  __resetRateLimit();
});

/*
  users.last_login was never written, so the admin user page showed
  "Last login: Never" for every account, including 141 that had signed in.
*/
describe("POST /api/auth/signin", () => {
  it("records the sign-in time on a successful sign-in", async () => {
    signInWithPassword.mockResolvedValue({ data: { user: { id: "user-1" } }, error: null });
    findUnique.mockResolvedValue(reviewer);
    update.mockResolvedValue({});

    const res = await call();

    expect(res.headers.get("location")).toBe("http://localhost:3000/reviewer");
    expect(update).toHaveBeenCalledOnce();
    const arg = update.mock.calls[0][0];
    expect(arg.where).toEqual({ id: "user-1" });
    expect(arg.data.lastLogin).toBeInstanceOf(Date);
  });

  it("still signs the person in when recording the time fails", async () => {
    signInWithPassword.mockResolvedValue({ data: { user: { id: "user-1" } }, error: null });
    findUnique.mockResolvedValue(reviewer);
    update.mockRejectedValue(new Error("db hiccup"));
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await call();

    expect(res.headers.get("location")).toBe("http://localhost:3000/reviewer");
    expect(res.headers.get("set-cookie")).toBeTruthy();
    spy.mockRestore();
  });

  it("records nothing when the credentials are rejected", async () => {
    signInWithPassword.mockResolvedValue({
      data: { user: null },
      error: { code: "invalid_credentials", message: "Invalid login credentials" },
    });

    const res = await call();

    expect(res.headers.get("location")).toBe("http://localhost:3000/login?error=invalid");
    expect(update).not.toHaveBeenCalled();
  });

  it("records nothing for a suspended account", async () => {
    signInWithPassword.mockResolvedValue({ data: { user: { id: "user-1" } }, error: null });
    findUnique.mockResolvedValue({ ...reviewer, disabledAt: new Date() });

    const res = await call();

    expect(res.headers.get("location")).toBe("http://localhost:3000/login?error=suspended");
    expect(update).not.toHaveBeenCalled();
  });
});
