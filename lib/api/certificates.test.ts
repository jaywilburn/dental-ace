import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CERT_ID, certRow, companyRow, courseRow, db, resetDb } from "@/test/fakes/api-db";

const { renderCertificatePdf, uploadToStorage, createSignedUrl, sendEmail } = vi.hoisted(() => ({
  renderCertificatePdf: vi.fn(),
  uploadToStorage: vi.fn(),
  createSignedUrl: vi.fn(),
  sendEmail: vi.fn(),
}));
vi.mock("@/lib/prisma", async () => ({ prisma: (await import("@/test/fakes/api-db")).fakePrisma }));
vi.mock("@/lib/pdf/certificate", () => ({ renderCertificatePdf }));
vi.mock("@/lib/storage", () => ({ uploadToStorage, createSignedUrl }));
vi.mock("@/lib/email/send", () => ({ sendEmail }));

import type { ApiCaller } from "@/lib/api/authenticate";
import { certificateResponse } from "@/lib/api/certificates";

const caller: ApiCaller = { credentialId: "cred-1", companyId: "company-1", mode: "LIVE" };
const PDF = Buffer.from("PDF-BYTES");

beforeEach(() => {
  resetDb();
  db.certs = [certRow()];
  renderCertificatePdf.mockResolvedValue(PDF);
  uploadToStorage.mockResolvedValue({});
  createSignedUrl.mockImplementation(async (_kind: string, path: string) => `https://files.test/${path}`);
});
afterEach(() => {
  vi.resetAllMocks();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

async function get(id = CERT_ID) {
  const res = await certificateResponse(caller, id);
  return { status: res.status, body: await res.json() };
}

describe("certificateResponse", () => {
  it("404 for another company, a failed row, an event, a superseded, a retired-course and a malformed id", async () => {
    const hidden = [
      { companyId: "company-2" },
      { passed: false },
      { eventId: "event-1", courseId: null },
      { supersededAt: new Date() },
    ];
    db.companies.push(companyRow({ id: "company-2" }));
    for (const change of hidden) {
      db.certs = [certRow(change)];
      expect(await get()).toMatchObject({ status: 404, body: { error: { code: "not_found" } } });
    }
    db.certs = [certRow()];
    db.courses = [courseRow({ retiredAt: new Date() })];
    expect((await get()).status).toBe(404);

    db.courses = [courseRow()];
    // A malformed id must not reach Prisma, which would throw on it.
    db.certs = [certRow({ id: "not-a-uuid" })];
    expect((await get("not-a-uuid")).status).toBe(404);
  });

  it("returns a certificate issued through /attend", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-01-15T18:22:10Z"));
    const res = await certificateResponse(caller, CERT_ID);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      id: CERT_ID,
      course_id: "ACE-2026-00062",
      course_title: "Antibiotic Guide",
      provider: "AROMS",
      ce_hours: 1,
      student_name: "Jane Doe",
      completed_on: "2026-12-15",
      issued_at: "2026-12-16T18:22:10.000Z",
      pdf_url: `https://files.test/${CERT_ID}.pdf`,
      pdf_url_expires_at: "2027-01-15T18:37:10.000Z",
    });
    expect(createSignedUrl).toHaveBeenCalledExactlyOnceWith("certs", `${CERT_ID}.pdf`, 900);
    expect(renderCertificatePdf).not.toHaveBeenCalled();
  });

  it("falls back to the issue date when there is no completion date", async () => {
    db.certs = [certRow({ completedAt: null })];
    expect((await get()).body.completed_on).toBe("2026-12-16");
  });

  it("returns a certificate of an expired course", async () => {
    db.courses = [courseRow({ expiresAt: new Date("2020-01-01") })];
    expect((await get()).status).toBe(200);
  });

  it("renders and stores a missing PDF without emailing", async () => {
    db.certs = [certRow({ certPdfUrl: null })];
    const { body } = await get();
    expect(body.pdf_url).toBe(`https://files.test/${CERT_ID}.pdf`);
    expect(renderCertificatePdf).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        attendeeName: "Jane Doe",
        certificateId: CERT_ID,
        ceHours: 1,
        companyName: "AROMS",
        deliveryMethod: "On Demand Recording",
      }),
    );
    expect(uploadToStorage).toHaveBeenCalledExactlyOnceWith({
      kind: "certs",
      path: `${CERT_ID}.pdf`,
      body: PDF,
      contentType: "application/pdf",
    });
    expect(db.certs[0]!.certPdfUrl).toBe(`${CERT_ID}.pdf`);
    expect(sendEmail).not.toHaveBeenCalled();

    // The next call uses the stored file.
    await get();
    expect(renderCertificatePdf).toHaveBeenCalledTimes(1);
  });

  it("both PDF fields are null when rendering, storage or the link fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const noPdf = { status: 200, body: { id: CERT_ID, pdf_url: null, pdf_url_expires_at: null } };

    db.certs = [certRow({ certPdfUrl: null })];
    renderCertificatePdf.mockRejectedValueOnce(new Error("render"));
    expect(await get()).toMatchObject(noPdf);
    uploadToStorage.mockRejectedValueOnce(new Error("storage"));
    expect(await get()).toMatchObject(noPdf);
    expect(db.certs[0]!.certPdfUrl).toBeNull();
    createSignedUrl.mockRejectedValueOnce(new Error("link"));
    expect(await get()).toMatchObject(noPdf);

    // A fixed label, the error's name and where it came from: a message can quote student data.
    const logged = ["[api] no PDF link for a certificate", expect.stringMatching(/^Error at \S+$/)];
    expect(log.mock.calls).toEqual([logged, logged, logged]);
  });

  it("a storage upload that never answers: both PDF fields are null after 10 seconds, and a later call works", async () => {
    vi.useFakeTimers();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    db.certs = [certRow({ certPdfUrl: null })];
    let finishUpload: () => void = () => {};
    uploadToStorage.mockReturnValueOnce(new Promise<void>((resolve) => (finishUpload = resolve)));
    const response = get();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await response).toMatchObject({
      status: 200,
      body: { id: CERT_ID, pdf_url: null, pdf_url_expires_at: null },
    });
    expect(log.mock.calls).toEqual([
      ["[api] no PDF link for a certificate", expect.stringMatching(/^TimeoutError at .*lib\/storage-time-limit\.ts/)],
    ]);

    // The upload finishing late changes nothing: the next call stores the file again.
    finishUpload();
    await vi.advanceTimersByTimeAsync(0);
    expect(db.certs[0]!.certPdfUrl).toBeNull();
    expect((await get()).body.pdf_url).toBe(`https://files.test/${CERT_ID}.pdf`);
    expect(uploadToStorage).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("never prints a certificate for a course with no CE hours", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    db.certs = [certRow({ certPdfUrl: null })];
    db.courses = [courseRow({ application: { courseTitle: "Guide", ceHours: null, deliveryMethod: null } })];
    expect((await get()).body.pdf_url).toBeNull();
    expect(renderCertificatePdf).not.toHaveBeenCalled();
  });
});
