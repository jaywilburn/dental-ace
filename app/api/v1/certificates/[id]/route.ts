import { withApiCaller } from "@/lib/api/authenticate";
import { certificateResponse } from "@/lib/api/certificates";

/*
  GET /api/v1/certificates/{id}. A certificate with a fresh PDF link, for the
  provider certificate API. The logic is in lib/api/certificates.ts.
*/

export const runtime = "nodejs";

export function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return withApiCaller(request, async (caller) => certificateResponse(caller, (await params).id));
}
