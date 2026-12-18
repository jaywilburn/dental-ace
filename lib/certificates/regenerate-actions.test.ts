import { describe, it, expect, vi, beforeEach } from "vitest";

/*
  regenerateCertificateAction: admin-only, validates the form, runs the shared
  core with the app's storage and email, and redirects back to the admin's
  search with a message that says exactly what happened.
*/

const { requireStaff, regenerate, redirectMock } = vi.hoisted(() => ({
  requireStaff: vi.fn(),
  regenerate: vi.fn(),
  redirectMock: vi.fn((url: string): never => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
}));

vi.mock("@/lib/auth/session", () => ({ requireStaff }));
vi.mock("@/lib/certificates/regenerate", () => ({ regenerateCertificate: regenerate }));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/storage", () => ({ uploadToStorage: vi.fn() }));
vi.mock("@/lib/email/send", () => ({ sendEmail: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: redirectMock }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { regenerateCertificateAction } from "@/lib/certificates/regenerate-actions";

const CERT_ID = "ad88dfce-4081-45cd-a773-44a37de4a097";

function form(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

const VALID = { certificateId: CERT_ID, sendEmail: "on", reason: "Never received it", q: "elisha" };
const page = (params: Record<string, string>) => `NEXT_REDIRECT:/admin/certificates?${new URLSearchParams(params)}`;

beforeEach(() => {
  vi.clearAllMocks();
  requireStaff.mockResolvedValue({ id: "admin-1" });
  regenerate.mockResolvedValue({
    status: "done",
    certificateId: CERT_ID,
    attendeeEmail: "lipssealedmyo@gmail.com",
    hadPdf: false,
    emailed: true,
  });
});

describe("regenerateCertificateAction", () => {
  it("is admin-only", async () => {
    await expect(regenerateCertificateAction(form(VALID))).rejects.toThrow();
    expect(requireStaff).toHaveBeenCalledWith("ADMIN");
  });

  it("runs the core as the signed-in admin and reports the email", async () => {
    await expect(regenerateCertificateAction(form(VALID))).rejects.toThrow(
      page({ q: "elisha", ok: "Certificate PDF created and emailed to lipssealedmyo@gmail.com." }),
    );
    expect(regenerate).toHaveBeenCalledWith(expect.objectContaining({ baseUrl: expect.any(String) }), {
      certificateId: CERT_ID,
      actorUserId: "admin-1",
      sendEmail: true,
      reason: "Never received it",
    });
  });

  it("reports a PDF created without an email", async () => {
    regenerate.mockResolvedValue({ status: "done", certificateId: CERT_ID, attendeeEmail: "a@b.co", hadPdf: true, emailed: false });
    await expect(regenerateCertificateAction(form({ ...VALID, sendEmail: "" }))).rejects.toThrow(
      page({ q: "elisha", ok: "Certificate PDF regenerated. No email was sent." }),
    );
  });

  it("says plainly when the PDF was stored but the email failed", async () => {
    regenerate.mockResolvedValue({
      status: "done",
      certificateId: CERT_ID,
      attendeeEmail: "a@b.co",
      hadPdf: false,
      emailed: false,
      emailError: "Resend 500",
    });
    await expect(regenerateCertificateAction(form(VALID))).rejects.toThrow(
      page({ q: "elisha", error: "The PDF was created, but the email to a@b.co failed (Resend 500). Try again." }),
    );
  });

  it("tells the admin not to retry when the email went out but was not recorded", async () => {
    regenerate.mockResolvedValue({ status: "unrecorded", attendeeEmail: "a@b.co", emailed: true, error: "boom" });
    await expect(regenerateCertificateAction(form(VALID))).rejects.toThrow(
      page({
        q: "elisha",
        error:
          "The certificate was emailed to a@b.co, but saving the record failed (boom). Do not try again; tell the developer.",
      }),
    );
  });

  it("never counts a log-mode send as emailed", async () => {
    const saved = process.env.RESEND_API_KEY;
    delete process.env.RESEND_API_KEY;
    try {
      await regenerateCertificateAction(form(VALID)).catch(() => {});
      const deps = regenerate.mock.calls[0][0];
      await expect(deps.sendEmail({ to: "a@b.co", subject: "s", react: null, attachments: [] })).rejects.toThrow(
        "Email is in log mode (no RESEND_API_KEY), so nothing was sent.",
      );
    } finally {
      if (saved !== undefined) process.env.RESEND_API_KEY = saved;
    }
  });

  it("shows a refusal as an error", async () => {
    regenerate.mockResolvedValue({ status: "refused", error: "Event certificates cannot be regenerated here." });
    await expect(regenerateCertificateAction(form(VALID))).rejects.toThrow(
      page({ q: "elisha", error: "Event certificates cannot be regenerated here." }),
    );
  });

  it("rejects a missing reason without running anything", async () => {
    await expect(regenerateCertificateAction(form({ ...VALID, reason: " " }))).rejects.toThrow(
      page({ q: "elisha", error: "Enter a reason for regenerating this certificate." }),
    );
    expect(regenerate).not.toHaveBeenCalled();
  });
});
