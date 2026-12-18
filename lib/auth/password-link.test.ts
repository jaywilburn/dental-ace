import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

beforeAll(() => {
  process.env.SESSION_SECRET = "test-secret-test-secret-test-secret-1234";
});

const { findUnique } = vi.hoisted(() => ({ findUnique: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique } } }));

import { resolvePasswordLink } from "@/lib/auth/password-link";
import { signSetPasswordToken } from "@/lib/auth/set-password-token";
import { signResetPasswordToken } from "@/lib/auth/reset-password-token";

afterEach(() => vi.clearAllMocks());

/*
  The set-password and reset-password pages name the account the link belongs
  to, so the person knows which email to sign in with and a password manager
  can save the new password against it.
*/
describe("resolvePasswordLink", () => {
  it("returns the account email for a valid set-password link", async () => {
    findUnique.mockResolvedValue({ email: "frank@example.com" });
    const link = await resolvePasswordLink("set", signSetPasswordToken("user-1"));
    expect(link).toEqual({ email: "frank@example.com" });
    expect(findUnique).toHaveBeenCalledWith({ where: { id: "user-1" }, select: { email: true } });
  });

  it("returns the account email for a valid reset link", async () => {
    findUnique.mockResolvedValue({ email: "frank@example.com" });
    const link = await resolvePasswordLink("reset", signResetPasswordToken("user-1"));
    expect(link).toEqual({ email: "frank@example.com" });
  });

  it("rejects a garbage token without touching the database", async () => {
    expect(await resolvePasswordLink("set", "garbage.token")).toBeNull();
    expect(findUnique).not.toHaveBeenCalled();
  });

  it("rejects an expired link", async () => {
    const twoDaysAgo = Math.floor(Date.now() / 1000) - 60 * 60 * 48;
    expect(await resolvePasswordLink("set", signSetPasswordToken("user-1", twoDaysAgo))).toBeNull();
  });

  it("does not accept a reset token on the set-password page, or the reverse", async () => {
    expect(await resolvePasswordLink("set", signResetPasswordToken("user-1"))).toBeNull();
    expect(await resolvePasswordLink("reset", signSetPasswordToken("user-1"))).toBeNull();
  });

  it("still accepts a valid link when the account lookup fails, without an email", async () => {
    findUnique.mockRejectedValue(new Error("db down"));
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await resolvePasswordLink("set", signSetPasswordToken("user-1"))).toEqual({ email: null });
    spy.mockRestore();
  });
});
