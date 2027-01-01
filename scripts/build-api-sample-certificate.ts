import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { SAMPLE_CERTIFICATE_ID } from "@/lib/api/sample";
import { renderCertificatePdf } from "@/lib/pdf/certificate";

/*
  Regenerates public/samples/api-sample-certificate.pdf, the PDF that test
  credentials of the provider certificate API link to. It is a build artifact:
  after a change to the certificate renderer, run `pnpm build:api-sample` and
  commit the file. Needs no environment.
*/
async function main(): Promise<void> {
  const buf = await renderCertificatePdf({
    attendeeName: "Sample Student",
    courseTitle: "Sample Course",
    courseIdNumber: "ACE-SAMPLE",
    certificateId: SAMPLE_CERTIFICATE_ID,
    ceHours: 1,
    completedAt: new Date("2027-01-01T12:00:00Z"),
    deliveryMethod: "On Demand Recording",
    companyName: "Sample Provider",
    watermark: "SAMPLE",
  });
  const dir = join(process.cwd(), "public", "samples");
  await mkdir(dir, { recursive: true });
  const outPath = join(dir, "api-sample-certificate.pdf");
  await writeFile(outPath, buf);
  console.log(`Wrote ${outPath} (${buf.length.toLocaleString()} bytes)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
