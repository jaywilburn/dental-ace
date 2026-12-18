import { describe, it, expect, afterEach } from "vitest";
import { rateLimitKeyFromHeaders } from "@/lib/verify/rate-limit";

/*
  Client IP for rate limiting. dentalace.org is served directly by Vercel (no
  Cloudflare in front, checked 2026-12-12), so `cf-connecting-ip` is just a
  header the client sent and must not be trusted unless TRUST_CF_CONNECTING_IP
  says a Cloudflare proxy really sets it.
*/

const h = (values: Record<string, string>) => new Headers(values);

afterEach(() => {
  delete process.env.TRUST_CF_CONNECTING_IP;
});

describe("rateLimitKeyFromHeaders", () => {
  it("uses Vercel's client IP over a forged cf-connecting-ip", () => {
    expect(
      rateLimitKeyFromHeaders(h({ "cf-connecting-ip": "198.51.100.7", "x-vercel-forwarded-for": "203.0.113.5" })),
    ).toBe("203.0.113.5");
  });

  it("ignores cf-connecting-ip entirely when no Cloudflare proxy is configured", () => {
    expect(rateLimitKeyFromHeaders(h({ "cf-connecting-ip": "198.51.100.7" }))).toBe("unknown");
    expect(
      rateLimitKeyFromHeaders(h({ "cf-connecting-ip": "198.51.100.7", "x-forwarded-for": "1.2.3.4, 10.0.0.9" })),
    ).toBe("10.0.0.9");
  });

  it("trusts cf-connecting-ip only when TRUST_CF_CONNECTING_IP is true", () => {
    process.env.TRUST_CF_CONNECTING_IP = "true";
    expect(
      rateLimitKeyFromHeaders(h({ "cf-connecting-ip": "198.51.100.7", "x-vercel-forwarded-for": "203.0.113.5" })),
    ).toBe("198.51.100.7");
  });

  it("never uses the client-claimed first X-Forwarded-For hop", () => {
    expect(rateLimitKeyFromHeaders(h({ "x-forwarded-for": "1.2.3.4, 10.0.0.9" }))).toBe("10.0.0.9");
  });
});
