import { withApiCaller } from "@/lib/api/authenticate";
import { submitCertificate } from "@/lib/api/submit";

/*
  POST /api/v1/certificates. Submit a student's quiz and get the certificate,
  for the provider certificate API. The logic is in lib/api/submit.ts.
*/

export const runtime = "nodejs";
// Storage waits can add up to about 20 seconds (lib/storage-time-limit.ts), and
// the certificate email is sent after the response.
export const maxDuration = 60;

export function POST(request: Request) {
  return withApiCaller(request, async (caller) =>
    // A body that is not JSON is reported as an invalid request, like null.
    submitCertificate(caller, await request.json().catch(() => null)),
  );
}
