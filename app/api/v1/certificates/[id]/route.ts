import { withApiCaller } from "@/lib/api/authenticate";
import { certificateResponse } from "@/lib/api/certificates";

/*
  GET /api/v1/certificates/{id}. A certificate with a fresh PDF link, for the
  provider certificate API. The logic is in lib/api/certificates.ts.
*/

export const runtime = "nodejs";
// Storing a missing PDF and signing its link can each wait 10 seconds on storage
// (lib/storage-time-limit.ts), on top of the render.
export const maxDuration = 60;

export function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return withApiCaller(request, async (caller) => certificateResponse(caller, (await params).id));
}
