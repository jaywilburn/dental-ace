import { describe, it, expect } from "vitest";
import { generateCredential, secretMatches } from "@/lib/api/credential-secret";

describe("credential-secret", () => {
  it("creates a live credential whose secret matches only its own hash", () => {
    const a = generateCredential("LIVE");
    const b = generateCredential("LIVE");
    expect(a.clientId).toMatch(/^dace_live_[\w-]{16,}$/);
    expect(a.secret).toMatch(/^dacesk_[\w-]{43}$/); // 32 random bytes, base64url
    expect(a.secretLast4).toBe(a.secret.slice(-4));
    expect(a.secretHash).not.toContain(a.secret);
    expect(secretMatches(a.secret, a.secretHash)).toBe(true);
    expect(secretMatches(b.secret, a.secretHash)).toBe(false);
    expect(secretMatches("", a.secretHash)).toBe(false);
  });

  it("marks a test client id", () => {
    expect(generateCredential("TEST").clientId).toMatch(/^dace_test_/);
  });
});
