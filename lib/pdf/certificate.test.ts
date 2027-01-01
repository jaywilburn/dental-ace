import { createHash } from "node:crypto";
import { inflateSync } from "node:zlib";
import { describe, it, expect } from "vitest";
import { renderCertificatePdf } from "@/lib/pdf/certificate";

const baseInput = {
  attendeeName: "Jane Hygienist",
  courseTitle: "Infection Control Essentials",
  courseIdNumber: "ACE-2026-00042",
  certificateId: "11111111-1111-1111-1111-111111111111",
  ceHours: 2,
  completedAt: new Date("2026-06-02T12:00:00Z"),
};

// Counts page objects (`/Type /Page`) without matching the page-tree node
// (`/Type /Pages`). PDFKit writes these dictionaries uncompressed, so the
// count is a reliable proxy for "nothing overflowed onto a second page."
function countPdfPages(buf: Buffer): number {
  return (buf.toString("latin1").match(/\/Type\s*\/Page(?![s])/g) ?? []).length;
}

// PDFKit stamps two nondeterministic values into every document: a wall-clock
// /CreationDate in the Info dictionary and a random /ID pair in the trailer.
// Pin both before comparing renders for content (in)equality.
function normalizePdf(buf: Buffer): string {
  return buf
    .toString("latin1")
    .replace(/\/CreationDate \(D:[^)]*\)/g, "/CreationDate (D:0)")
    .replace(/\/ID \[<[0-9a-fA-F]+> <[0-9a-fA-F]+>\]/g, "/ID [<0> <0>]");
}

// What is drawn on the page, unpacked so the compression level does not matter.
function pageContent(buf: Buffer): string {
  const streams = buf.toString("latin1").matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g);
  return [...streams].map(([, data]) => inflateSync(Buffer.from(data!, "latin1")).toString("latin1")).join("");
}

describe("renderCertificatePdf", () => {
  it("returns a non-empty PDF buffer", async () => {
    const buf = await renderCertificatePdf(baseInput);
    expect(Buffer.isBuffer(buf)).toBe(true);
    expect(buf.length).toBeGreaterThan(500);
    expect(buf.subarray(0, 4).toString("latin1")).toBe("%PDF");
  });

  it("renders a license number line when one is provided", async () => {
    // Same input, once without and once with a license number: the license
    // line adds text, so the two PDFs must differ. Stays on a single page.
    const without = await renderCertificatePdf(baseInput);
    const withLicense = await renderCertificatePdf({
      ...baseInput,
      licenseNumber: "TX-RDH-91043",
    });
    expect(normalizePdf(withLicense)).not.toBe(normalizePdf(without));
    expect(countPdfPages(withLicense)).toBe(1);
  });

  it("skips the license line for null, empty, and whitespace-only values", async () => {
    const without = await renderCertificatePdf(baseInput);
    const withNull = await renderCertificatePdf({ ...baseInput, licenseNumber: null });
    const withEmpty = await renderCertificatePdf({ ...baseInput, licenseNumber: "" });
    const withBlank = await renderCertificatePdf({ ...baseInput, licenseNumber: "   " });
    expect(normalizePdf(withNull)).toBe(normalizePdf(without));
    expect(normalizePdf(withEmpty)).toBe(normalizePdf(without));
    expect(normalizePdf(withBlank)).toBe(normalizePdf(without));
  });

  it("stays on a single page with both a Course Format and a license number", async () => {
    const buf = await renderCertificatePdf({
      ...baseInput,
      deliveryMethod: "LIVE In Person",
      licenseNumber: "TX-RDH-91043",
    });
    expect(countPdfPages(buf)).toBe(1);
  });

  // The hash was taken before the watermark option existed. It changes with any
  // change to the certificate's layout, which should be deliberate.
  it("draws a certificate without a watermark exactly as before the option existed", async () => {
    const buf = await renderCertificatePdf({
      ...baseInput,
      deliveryMethod: "LIVE In Person",
      licenseNumber: "TX-RDH-91043",
      companyName: "AROMS",
    });
    expect(createHash("sha256").update(pageContent(buf)).digest("hex")).toMatchInlineSnapshot(`"4ee0c3c74f9902dd6506ae36cc0d3f5b83e92854166e5228908e92683e712cd6"`);
  });

  it("draws the watermark over the certificate, still on one page", async () => {
    const plain = await renderCertificatePdf(baseInput);
    const marked = await renderCertificatePdf({ ...baseInput, watermark: "SAMPLE" });
    // Everything the plain certificate draws, then more.
    expect(pageContent(marked).startsWith(pageContent(plain).trimEnd())).toBe(true);
    expect(pageContent(marked).length).toBeGreaterThan(pageContent(plain).length);
    expect(countPdfPages(marked)).toBe(1);
  });
});
