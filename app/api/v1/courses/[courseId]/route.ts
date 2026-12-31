import { withApiCaller } from "@/lib/api/authenticate";
import { courseResponse } from "@/lib/api/courses";

/*
  GET /api/v1/courses/{course_id}. A course's quiz, without its answers, for the
  provider certificate API. The logic is in lib/api/courses.ts.
*/

export const runtime = "nodejs";

export function GET(request: Request, { params }: { params: Promise<{ courseId: string }> }) {
  // Next has already percent-decoded the segment. Do not decode it again.
  return withApiCaller(request, async (caller) =>
    courseResponse(caller, (await params).courseId),
  );
}
