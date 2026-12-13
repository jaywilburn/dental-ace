import { describe, it, expect } from "vitest";
import {
  BLOCKED_ALERT_KIND,
  blockedAlertKey,
  parseWaitlistForm,
  isWaitlistLinkOpen,
  waitlistLinkUrl,
  mergeRecipients,
} from "@/lib/attend/cert-waitlist-rules";

const TOKEN = "3f1c2b9a-1d2e-4f3a-9b8c-7d6e5f4a3b2c";
const NOW = new Date("2026-12-12T15:00:00Z");

describe("blockedAlertKey", () => {
  it("throttles to one alert per company per UTC day", () => {
    expect(blockedAlertKey("c1", NOW)).toEqual({
      companyId: "c1",
      kind: BLOCKED_ALERT_KIND,
      refId: "c1",
      periodKey: "2026-12-12",
    });
    expect(blockedAlertKey("c1", new Date("2026-12-12T23:59:59Z")).periodKey).toBe("2026-12-12");
    expect(blockedAlertKey("c1", new Date("2026-12-13T00:00:01Z")).periodKey).toBe("2026-12-13");
  });
});

describe("parseWaitlistForm", () => {
  const valid = { token: TOKEN, kind: "course", attendeeName: "  Jane Doe ", attendeeEmail: " Jane@Example.com " };

  it("accepts a name and email, trimmed, with the email lowercased", () => {
    const r = parseWaitlistForm(valid);
    expect(r).toEqual({
      ok: true,
      data: { token: TOKEN, kind: "course", attendeeName: "Jane Doe", attendeeEmail: "jane@example.com" },
    });
  });

  it("accepts the event kind", () => {
    const r = parseWaitlistForm({ ...valid, kind: "event" });
    expect(r.ok && r.data.kind).toBe("event");
  });

  it("reports field errors for a missing name and a bad email", () => {
    const r = parseWaitlistForm({ ...valid, attendeeName: "J", attendeeEmail: "nope" });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(Object.keys(r.fieldErrors).sort()).toEqual(["attendeeEmail", "attendeeName"]);
  });

  it("rejects an address on a TLD that does not exist", () => {
    const r = parseWaitlistForm({ ...valid, attendeeEmail: "jane@gmail.con" });
    expect(r.ok).toBe(false);
  });

  it("rejects a malformed token or kind", () => {
    expect(parseWaitlistForm({ ...valid, token: "abc" }).ok).toBe(false);
    expect(parseWaitlistForm({ ...valid, kind: "other" }).ok).toBe(false);
  });
});

describe("isWaitlistLinkOpen", () => {
  const future = new Date("2027-01-01T00:00:00Z");
  const past = new Date("2026-01-01T00:00:00Z");

  it("is open for an unexpired, unretired course", () => {
    expect(isWaitlistLinkOpen({ kind: "course", expiresAt: future, retiredAt: null }, NOW)).toBe(true);
  });

  it("is closed for an expired or retired course", () => {
    expect(isWaitlistLinkOpen({ kind: "course", expiresAt: past, retiredAt: null }, NOW)).toBe(false);
    expect(isWaitlistLinkOpen({ kind: "course", expiresAt: future, retiredAt: past }, NOW)).toBe(false);
  });

  it("is open only for an approved, unexpired event", () => {
    expect(isWaitlistLinkOpen({ kind: "event", status: "APPROVED", expiresAt: future }, NOW)).toBe(true);
    expect(isWaitlistLinkOpen({ kind: "event", status: "APPROVED", expiresAt: past }, NOW)).toBe(false);
    expect(isWaitlistLinkOpen({ kind: "event", status: "APPROVED", expiresAt: null }, NOW)).toBe(false);
    expect(isWaitlistLinkOpen({ kind: "event", status: "PENDING", expiresAt: future }, NOW)).toBe(false);
  });
});

describe("waitlistLinkUrl", () => {
  it("builds the course and event attendee links", () => {
    expect(waitlistLinkUrl("https://www.dentalace.org", "course", TOKEN)).toBe(
      `https://www.dentalace.org/attend/${TOKEN}`,
    );
    expect(waitlistLinkUrl("https://www.dentalace.org/", "event", TOKEN)).toBe(
      `https://www.dentalace.org/attend/event/${TOKEN}`,
    );
  });
});

describe("mergeRecipients", () => {
  it("joins company and ops addresses without case-insensitive duplicates", () => {
    expect(mergeRecipients(["owner@acme.com", "Info@DentalACE.org"], ["info@dentalace.org"])).toEqual([
      "owner@acme.com",
      "Info@DentalACE.org",
    ]);
  });

  it("falls back to ops alone when the company has no account holder", () => {
    expect(mergeRecipients([], ["info@dentalace.org"])).toEqual(["info@dentalace.org"]);
  });
});
