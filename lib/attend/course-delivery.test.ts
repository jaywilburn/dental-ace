import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render } from "@react-email/components";

/*
  Delivery runs after the certificate is committed, so it must never throw, and
  its logs must name the certificate rather than the attendee. Recipient casing
  and the no-attachment email are covered through the page in actions.test.ts.
*/

const { sendEmail, renderCertificatePdf, uploadToStorage, signCertClaimToken, update } = vi.hoisted(() => ({
  sendEmail: vi.fn(),
  renderCertificatePdf: vi.fn(),
  uploadToStorage: vi.fn(),
  signCertClaimToken: vi.fn(),
  update: vi.fn(),
}));
vi.mock("@/lib/email/send", () => ({ sendEmail }));
vi.mock("@/lib/pdf/certificate", () => ({ renderCertificatePdf }));
vi.mock("@/lib/storage", () => ({ uploadToStorage }));
vi.mock("@/lib/protrack/cert-claim-token", () => ({ signCertClaimToken }));
vi.mock("@/lib/prisma", () => ({ prisma: { issuedCertificate: { update } } }));

import {
  emailCertificate,
  renderAndStoreCertificate,
  type CertificateDelivery,
} from "@/lib/attend/course-delivery";

const PDF = Buffer.from("PDF-BYTES");
const delivery: CertificateDelivery = {
  course: {
    id: "course-1",
    companyId: "company-1",
    courseIdNumber: "ACE-1001",
    attendeeLinkToken: "link-token",
    company: { name: "Bright Smile CE" },
    application: { courseTitle: "Infection Control", ceHours: 2, courseType: null, deliveryMethod: null },
  },
  attendee: { name: "John Doe", email: "John@CEExchange.io", licenseNumber: null, licenseType: null, licenseStates: ["TX"] },
  courseFormat: "On Demand Recording",
  completedAt: new Date("2026-12-01T12:00:00Z"),
  certificateId: "cert-1",
  viaApi: false,
};

describe("course delivery", () => {
  let log: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    vi.resetAllMocks();
    renderCertificatePdf.mockResolvedValue(PDF);
    signCertClaimToken.mockReturnValue("signed-token");
    log = vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => log.mockRestore());

  it("stores the PDF and saves its path on the certificate", async () => {
    expect(await renderAndStoreCertificate(delivery)).toEqual({ pdf: PDF, pdfPath: "cert-1.pdf" });
    expect(update).toHaveBeenCalledWith({ where: { id: "cert-1" }, data: { certPdfUrl: "cert-1.pdf" } });
  });

  it("keeps the PDF bytes but reports no path when storage fails", async () => {
    uploadToStorage.mockRejectedValue(new Error("storage down"));
    expect(await renderAndStoreCertificate(delivery)).toEqual({ pdf: PDF, pdfPath: null });
    expect(update).not.toHaveBeenCalled();
  });

  it("treats storage that never answers as failed after 10 seconds, even if it fails later", async () => {
    vi.useFakeTimers();
    try {
      let failUpload: (err: Error) => void = () => {};
      uploadToStorage.mockReturnValue(new Promise((_, reject) => (failUpload = reject)));
      const result = renderAndStoreCertificate(delivery);
      await vi.advanceTimersByTimeAsync(10_000);
      expect(await result).toEqual({ pdf: PDF, pdfPath: null });
      // Vitest fails the run if this rejection is left unhandled.
      failUpload(new Error("connection reset"));
      await vi.advanceTimersByTimeAsync(0);
      expect(update).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("leaves no timer behind when storage answers", async () => {
    vi.useFakeTimers();
    try {
      await renderAndStoreCertificate(delivery);
      uploadToStorage.mockRejectedValue(new Error("storage down"));
      await renderAndStoreCertificate(delivery);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  const CLAIM_PATH = "/api/protrack/claim-certificate?token=signed-token";
  const sentHtml = () => render(sendEmail.mock.calls[0][0].react);

  it("links the course's attendee page and the claim URL for a page delivery", async () => {
    await emailCertificate(delivery, PDF);
    const html = await sentHtml();
    expect(html).toContain('/attend/link-token"');
    expect(html).toContain(CLAIM_PATH);
  });

  it("sends an API student the claim URL but no attendee page link", async () => {
    await emailCertificate({ ...delivery, viaApi: true }, PDF);
    const html = await sentHtml();
    expect(html).not.toContain("/attend/");
    expect(html).toContain(CLAIM_PATH);
  });

  it("logs a failed send by certificate id, never the address", async () => {
    sendEmail.mockRejectedValue(new Error("Resend send failed: John@CEExchange.io bounced"));
    await expect(emailCertificate(delivery, PDF)).resolves.toBeUndefined();
    const logged = log.mock.calls.flat().map(String).join(" ");
    expect(logged).toContain("cert-1");
    expect(logged).not.toMatch(/CEExchange/i);
  });

  it("logs why a render or a store failed, by certificate id and without any address", async () => {
    renderCertificatePdf.mockRejectedValueOnce(new Error("bad font for John@CEExchange.io"));
    await renderAndStoreCertificate(delivery);
    uploadToStorage.mockRejectedValueOnce(new Error("quota exceeded for John@CEExchange.io"));
    await renderAndStoreCertificate(delivery);

    expect(log.mock.calls).toEqual([
      ["[course-delivery] PDF render failed for certificate cert-1: bad font for [email]"],
      ["[course-delivery] PDF storage failed for certificate cert-1: quota exceeded for [email]"],
    ]);
  });

  it("does not throw when the claim link cannot be signed", async () => {
    signCertClaimToken.mockImplementation(() => {
      throw new Error("missing secret");
    });
    await expect(emailCertificate(delivery, PDF)).resolves.toBeUndefined();
    expect(sendEmail).not.toHaveBeenCalled();
  });
});
