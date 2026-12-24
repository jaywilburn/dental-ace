import { describe, it, expect, vi, beforeEach } from "vitest";

const { requireStaff, correct, redirectMock } = vi.hoisted(() => ({
  requireStaff: vi.fn(),
  correct: vi.fn(),
  redirectMock: vi.fn((url: string): never => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
}));
vi.mock("@/lib/auth/session", () => ({ requireStaff }));
vi.mock("@/lib/certificates/correct", () => ({ correctCertificate: correct }));
vi.mock("@/lib/certificates/regenerate-deps", () => ({ appRegenerateDeps: () => ({}) }));
vi.mock("next/navigation", () => ({ redirect: redirectMock }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { correctCertificateAction } from "@/lib/certificates/correct-actions";

const CERT_ID = "ad88dfce-4081-45cd-a773-44a37de4a097";
const VALID: Record<string, string> = {
  certificateId: CERT_ID,
  attendeeName: "Jane Doe",
  licenseNumber: "54321",
  licenseType: "RDH",
  sendEmail: "on",
  reason: "Typo",
  q: "jane",
};
const form = (fields: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
};
const page = (params: Record<string, string>) => `NEXT_REDIRECT:/admin/certificates?${new URLSearchParams(params)}`;
const changes = { licenseNumber: { from: "12345", to: "54321" } };
const done = { status: "done", certificateId: CERT_ID, attendeeEmail: "a@b.co", hadPdf: true, emailed: true };

beforeEach(() => {
  vi.clearAllMocks();
  requireStaff.mockResolvedValue({ id: "admin-1" });
});

describe("correctCertificateAction", () => {
  it("is admin-only", async () => {
    requireStaff.mockRejectedValue(new Error("NEXT_REDIRECT:/home"));
    await expect(correctCertificateAction(form(VALID))).rejects.toThrow("NEXT_REDIRECT:/home");
    expect(requireStaff).toHaveBeenCalledWith("ADMIN");
    expect(correct).not.toHaveBeenCalled();
  });

  it("rejects a missing reason without saving", async () => {
    await expect(correctCertificateAction(form({ ...VALID, reason: "" }))).rejects.toThrow(
      page({ q: "jane", error: "Enter a reason for this correction." }),
    );
    expect(correct).not.toHaveBeenCalled();
  });

  it.each([
    [{ status: "refused", error: "Nothing changed." }, { error: "Nothing changed." }],
    [{ status: "failed", error: "boom" }, { error: "The correction was not saved (boom). Nothing was sent." }],
    [{ status: "saved", changes, reissue: done }, { ok: "Corrected the license number. The new certificate was emailed to a@b.co." }],
    [
      { status: "saved", changes, reissue: { ...done, emailed: false } },
      { ok: "Corrected the license number and saved a new PDF. No email was sent." },
    ],
    [
      { status: "saved", changes, reissue: { ...done, emailed: false, emailError: "Resend 500" } },
      { error: "Corrected the license number and saved a new PDF, but the email to a@b.co failed (Resend 500). Use Regenerate PDF to send it." },
    ],
    [
      { status: "saved", changes, reissue: { status: "failed", error: "The PDF could not be stored: down" } },
      { error: "Corrected the license number, but the certificate PDF still shows the old details (The PDF could not be stored: down). Use Regenerate PDF to finish." },
    ],
    [
      { status: "saved", changes, reissue: { status: "unrecorded", attendeeEmail: "a@b.co", emailed: true, error: "db" } },
      { error: "Corrected the license number and emailed the new certificate to a@b.co, but recording it failed (db). Do not send it again; tell the developer." },
    ],
  ])("reports %o", async (outcome, params) => {
    correct.mockResolvedValue(outcome);
    await expect(correctCertificateAction(form(VALID))).rejects.toThrow(page({ q: "jane", ...params }));
  });
});
