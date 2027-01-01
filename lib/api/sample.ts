import "server-only";
import type { ApiCertificate } from "@/lib/api/certificates";
import { appBaseUrl } from "@/lib/app-url";

/*
  The certificate a TEST credential gets. A real certificate is an AADB record
  that appears in public Verify, so test mode answers with this fixed one and a
  stored PDF marked SAMPLE (pnpm build:api-sample), and saves nothing.
*/

export const SAMPLE_CERTIFICATE_ID = "00000000-0000-4000-8000-000000000001";

/** How long a PDF link is good for, live or sample. */
export const PDF_LINK_SECONDS = 900;

export function sampleCertificate(overrides: Partial<ApiCertificate> = {}): ApiCertificate {
  const now = new Date();
  return {
    id: SAMPLE_CERTIFICATE_ID,
    course_id: "ACE-SAMPLE",
    course_title: "Sample Course",
    provider: "Sample Provider",
    ce_hours: 1,
    student_name: "Sample Student",
    completed_on: now.toISOString().slice(0, 10),
    issued_at: now.toISOString(),
    pdf_url: `${appBaseUrl()}/samples/api-sample-certificate.pdf`,
    pdf_url_expires_at: new Date(now.getTime() + PDF_LINK_SECONDS * 1000).toISOString(),
    ...overrides,
  };
}
