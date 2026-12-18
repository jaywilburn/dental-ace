import { describe, expect, it } from "vitest";
import {
  loginEmailPrefill,
  loginErrorMessage,
  loginInfoMessage,
  passwordSavedRedirect,
} from "@/lib/auth/login-messages";

/*
  The sign-in page's banners and the redirect that lands on it after a password
  is saved. A reviewer set a password on 2026-12-17 and was rejected at sign-in
  eight seconds later: /login?set=1 showed no confirmation, nothing said which
  email the password belonged to, and a throttled sign-in showed no message.
*/

describe("loginErrorMessage", () => {
  it("explains a throttled sign-in instead of showing nothing", () => {
    const msg = loginErrorMessage("rate_limited");
    expect(msg).toMatch(/too many sign-in attempts/i);
    expect(msg).toMatch(/15 minutes/);
  });

  it("has text for every code a route redirects to /login with", () => {
    // Keep in step with: grep -rho "/login?error=[a-z_]*" app lib
    const codes = [
      "missing", "invalid", "rate_limited", "unverified", "suspended",
      "verification", "noaccount", "forbidden", "cert_claim",
    ];
    for (const code of codes) expect(loginErrorMessage(code), code).toBeTruthy();
  });

  it("explains a dead certificate link", () => {
    expect(loginErrorMessage("cert_claim")).toBe("That certificate link is invalid or has expired.");
  });

  it("keeps the neutral invalid-credentials message", () => {
    expect(loginErrorMessage("invalid")).toBe("Invalid email or password.");
  });

  it("returns null for no error or an unknown code", () => {
    expect(loginErrorMessage(undefined)).toBeNull();
    expect(loginErrorMessage("nonsense")).toBeNull();
  });
});

describe("loginInfoMessage", () => {
  it("confirms a password set from an invite link", () => {
    expect(loginInfoMessage({ set: "1" })).toBe("Your password has been set. Sign in below.");
  });

  it("confirms a password reset", () => {
    expect(loginInfoMessage({ reset: "1" })).toBe("Your password has been reset. Please sign in.");
  });

  it("returns null when there is nothing to report", () => {
    expect(loginInfoMessage({})).toBeNull();
  });
});

describe("passwordSavedRedirect", () => {
  it("carries the account email so sign-in can prefill it", () => {
    expect(passwordSavedRedirect("set", "frank@example.com")).toBe(
      "/login?set=1&email=frank%40example.com",
    );
    expect(passwordSavedRedirect("reset", "frank@example.com")).toBe(
      "/login?reset=1&email=frank%40example.com",
    );
  });

  it("omits the email when it is not known", () => {
    expect(passwordSavedRedirect("set", undefined)).toBe("/login?set=1");
    expect(passwordSavedRedirect("reset", null)).toBe("/login?reset=1");
  });
});

describe("loginEmailPrefill", () => {
  it("accepts a plain email, trimmed", () => {
    expect(loginEmailPrefill("  frank@example.com ")).toBe("frank@example.com");
  });

  it("accepts an address with an apostrophe", () => {
    expect(loginEmailPrefill("o'brien@clinic.org")).toBe("o'brien@clinic.org");
  });

  it("drops anything that is not a single plausible email", () => {
    expect(loginEmailPrefill(undefined)).toBeUndefined();
    expect(loginEmailPrefill("")).toBeUndefined();
    expect(loginEmailPrefill("not an email")).toBeUndefined();
    expect(loginEmailPrefill('"><script>alert(1)</script>@x.com')).toBeUndefined();
    expect(loginEmailPrefill(["a@example.com", "b@example.com"])).toBeUndefined();
    expect(loginEmailPrefill(`${"a".repeat(250)}@example.com`)).toBeUndefined();
  });
});
