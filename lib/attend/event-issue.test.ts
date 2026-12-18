import { describe, it, expect, vi } from "vitest";
import { issueEventCertificateTx } from "@/lib/attend/event-issue";

/*
  The event issue path reports the same balance crossing as the single-course
  path (lib/attend/issue.ts), so one event certificate that lands the company
  on its alert threshold, or takes its last certificate, alerts the provider
  right away.
*/

function fakeTx(certBalance: number) {
  return {
    company: {
      findUniqueOrThrow: vi.fn().mockResolvedValue({ certBalance, certAlertThreshold: 25 }),
      update: vi.fn().mockResolvedValue({}),
    },
    event: { update: vi.fn().mockResolvedValue({}) },
    issuedCertificate: { create: vi.fn().mockResolvedValue({ id: "cert-evt-1" }) },
  };
}

const input = {
  eventId: "event-1",
  companyId: "company-1",
  attendeeName: "Jane",
  attendeeEmail: "jane@example.com",
  licenseStates: ["TX"],
  quizResponses: [],
  score: 5,
  ceHours: 6,
  attendedSessionIds: [],
  completedAt: new Date("2026-01-15T12:00:00"),
};

describe("issueEventCertificateTx balance crossing", () => {
  it("reports a low balance when this certificate lands on the alert threshold", async () => {
    // @ts-expect-error fake tx shape
    const result = await issueEventCertificateTx(fakeTx(26), input);
    expect(result).toEqual({ id: "cert-evt-1", balanceAlert: "low" });
  });

  it("reports an exhausted balance when this was the last certificate", async () => {
    // @ts-expect-error fake tx shape
    const result = await issueEventCertificateTx(fakeTx(1), input);
    expect(result).toEqual({ id: "cert-evt-1", balanceAlert: "exhausted" });
  });

  it("reports nothing away from the threshold", async () => {
    // @ts-expect-error fake tx shape
    const result = await issueEventCertificateTx(fakeTx(40), input);
    expect(result).toEqual({ id: "cert-evt-1", balanceAlert: null });
  });
});
