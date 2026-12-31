import { z } from "zod";
import { UNSTORABLE } from "@/lib/api/unstorable";
import type { AttemptAttendee } from "@/lib/attend/course-attempt";
import { attendeeSubmissionSchema } from "@/lib/attend/schemas";
import { JURISDICTION_CODES } from "@/lib/protrack/reference";

/*
  The body of POST /api/v1/certificates. The student's fields follow the
  attendee form's own rules (lib/attend/schemas.ts), so a certificate issued
  through the API holds nothing our page would refuse. Problems are reported
  under the request's own field paths, such as student.email.
*/

const form = attendeeSubmissionSchema.shape;

// Checked before the form's rules, which trim and would hide some of these.
const text = z.string().refine((s) => !UNSTORABLE.test(s), "Remove the control characters");

/** Optional: absent, null and blank all mean "not given". */
const optional = <T extends z.ZodType<string, string>>(rule: T) =>
  text
    .pipe(rule)
    .nullish()
    .transform((s) => s || null);

const submissionSchema = z.object({
  attempt_id: text.pipe(
    z.string().min(1, "Send your own ID for this quiz submission").max(100, "Use at most 100 characters"),
  ),
  course_id: text,
  quiz_version: text,
  student: z.object({
    name: text.pipe(form.attendeeName),
    email: text.pipe(form.attendeeEmail),
    // The form uppercases and removes repeats in the browser.
    license_states: z
      .array(z.string())
      .transform((codes) => [...new Set(codes.map((code) => code.toUpperCase()))])
      .pipe(form.licenseStates)
      .refine(
        (codes) => codes.every((code) => JURISDICTION_CODES.includes(code)),
        "Use US state or Canadian province codes, such as TX or ON",
      ),
    license_number: optional(form.licenseNumber.unwrap()),
    license_type: optional(form.licenseType.unwrap()),
  }),
  completed_on: form.completionDate,
  attendance_confirmed: form.affirmed,
  // Which questions and options exist is checked against the course's quiz
  // (answersFromIds, lib/api/quiz.ts).
  answers: z.array(z.object({ question_id: z.string(), answer: z.string() })),
});

export type Submission = {
  attemptId: string;
  courseId: string;
  quizVersion: string;
  attendee: AttemptAttendee;
  completedOn: string;
  answers: { question_id: string; answer: string }[];
};

/** The path up to the first list index, so a bad list entry names its list. */
function fieldName(path: PropertyKey[]): string {
  const index = path.findIndex((part) => typeof part === "number");
  return (index === -1 ? path : path.slice(0, index)).join(".");
}

export function parseSubmission(
  body: unknown,
): { ok: true; data: Submission } | { ok: false; fields: Record<string, string[]> } {
  const parsed = submissionSchema.safeParse(body);
  if (parsed.success) {
    const { student, ...sub } = parsed.data;
    return {
      ok: true,
      data: {
        attemptId: sub.attempt_id,
        courseId: sub.course_id,
        quizVersion: sub.quiz_version,
        attendee: {
          name: student.name,
          email: student.email,
          licenseNumber: student.license_number,
          licenseType: student.license_type,
          licenseStates: student.license_states,
        },
        completedOn: sub.completed_on,
        answers: sub.answers,
      },
    };
  }

  const fields: Record<string, string[]> = {};
  for (const issue of parsed.error.issues) {
    if (issue.path.length === 0) return { ok: false, fields: { body: ["Send a JSON object."] } };
    const messages = (fields[fieldName(issue.path)] ??= []);
    if (!messages.includes(issue.message)) messages.push(issue.message);
  }
  return { ok: false, fields };
}
