import { describe, it, expect, beforeAll } from "vitest";
import { signApiToken, verifyApiToken } from "@/lib/api/access-token";
import { signCertClaimToken } from "@/lib/protrack/cert-claim-token";

beforeAll(() => {
  process.env.SESSION_SECRET = "test-secret-test-secret-test-secret-1234"; // >=32 chars
});

describe("access-token", () => {
  it("round-trips until it expires", () => {
    const t = signApiToken("cred-1", 1000);
    expect(verifyApiToken(t, 1000 + 3599)).toBe("cred-1");
    expect(verifyApiToken(t, 1000 + 3600)).toBeNull();
  });

  it("rejects tampering and garbage", () => {
    const t = signApiToken("cred-1", 1000);
    for (const bad of [t.slice(0, -1) + (t.endsWith("A") ? "B" : "A"), "", ".", "a.b", "x"]) {
      expect(verifyApiToken(bad, 1000)).toBeNull();
    }
  });

  it("rejects a swapped payload under a valid signature", () => {
    const [payload, sig] = signApiToken("cred-1", 1000).split(".");
    const otherCredential = signApiToken("cred-2", 1000).split(".")[0];
    const laterExpiry = signApiToken("cred-1", 2000).split(".")[0];
    expect(verifyApiToken(`${payload}.${sig}`, 1000)).toBe("cred-1");
    expect(verifyApiToken(`${otherCredential}.${sig}`, 1000)).toBeNull();
    expect(verifyApiToken(`${laterExpiry}.${sig}`, 1000)).toBeNull();
  });

  it("rejects a certificate claim token", () => {
    expect(verifyApiToken(signCertClaimToken("cred-1", 1000), 1000)).toBeNull();
  });
});
