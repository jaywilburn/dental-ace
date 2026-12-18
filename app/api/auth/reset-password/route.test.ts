import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

beforeAll(() => {
  process.env.SESSION_SECRET = "test-secret-test-secret-test-secret-1234";
});

const { updateUserById, confirmEmailAndActivate } = vi.hoisted(() => ({
  updateUserById: vi.fn(),
  confirmEmailAndActivate: vi.fn(),
}));
vi.mock("@/lib/supabase/service-role", () => ({
  createServiceRoleClient: () => ({ auth: { admin: { updateUserById } } }),
}));
vi.mock("@/lib/auth/activate-account", () => ({ confirmEmailAndActivate }));

import { POST } from "@/app/api/auth/reset-password/route";
import { signResetPasswordToken } from "@/lib/auth/reset-password-token";

function call(fields: Record<string, string>) {
  const body = new FormData();
  for (const [k, v] of Object.entries(fields)) body.set(k, v);
  return POST(new NextRequest("http://localhost:3000/api/auth/reset-password", { method: "POST", body }));
}

afterEach(() => vi.clearAllMocks());

describe("POST /api/auth/reset-password", () => {
  it("saves the password and sends the person to sign-in with their email prefilled", async () => {
    updateUserById.mockResolvedValue({ data: { user: { email: "frank@example.com" } }, error: null });
    confirmEmailAndActivate.mockResolvedValue(undefined);

    const res = await call({ token: signResetPasswordToken("user-1"), password: "correct horse battery" });

    expect(updateUserById).toHaveBeenCalledWith("user-1", { password: "correct horse battery" });
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(
      "http://localhost:3000/login?reset=1&email=frank%40example.com",
    );
  });

  it("rejects an invalid token without writing a password", async () => {
    const res = await call({ token: "garbage.token", password: "correct horse battery" });
    expect(updateUserById).not.toHaveBeenCalled();
    expect(res.headers.get("location")).toContain("/reset-password?error=");
  });
});
