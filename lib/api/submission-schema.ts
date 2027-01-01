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

/*
  Text, checked before the form's rules, which trim and would hide some of these
  characters. `message` is for a value that is missing or not text. Every type
  below has one, because Zod's own wording means nothing to a caller.
*/
const text = (message: string) =>
  z.string(message).refine((s) => !UNSTORABLE.test(s), "Remove the control characters");

/** Optional: absent, null and blank all mean "not given". */
const optional = <T extends z.ZodType<string, string>>(message: string, rule: T) =>
  text(message)
    .pipe(rule)
    .nullish()
    .transform((s) => s || null);

const SEND = {
  attemptId: "Send your own ID for this quiz submission, as text",
  courseId: "Send the course's DentalACE number as text",
  quizVersion: "Send the quiz_version from the course response, as text",
  states: 'Send a list of two-letter codes, such as ["TX"]',
  date: "Send the completion date as text in the form YYYY-MM-DD, such as 2026-12-15",
  answers: "Send a list with one entry for each question, each with a question_id and an answer",
};

export const submissionSchema = z.object({
  attempt_id: text(SEND.attemptId).pipe(
    z.string().min(1, SEND.attemptId).max(100, "Use at most 100 characters"),
  ),
  course_id: text(SEND.courseId).pipe(z.string().min(1, SEND.courseId)),
  quiz_version: text(SEND.quizVersion).pipe(z.string().min(1, SEND.quizVersion)),
  student: z.object(
    {
      name: text("Send the student's full name as text").pipe(form.attendeeName),
      email: text("Send the student's email address as text").pipe(form.attendeeEmail),
      // The form uppercases and removes repeats in the browser.
      license_states: z
        .array(z.string(SEND.states), SEND.states)
        .transform((codes) => [...new Set(codes.map((code) => code.toUpperCase()))])
        .pipe(form.licenseStates)
        .refine(
          (codes) => codes.every((code) => JURISDICTION_CODES.includes(code)),
          "Use US state or Canadian province codes, such as TX or ON",
        ),
      license_number: optional("Send the license number as text, or leave it out", form.licenseNumber.unwrap()),
      license_type: optional("Send the license type as text, or leave it out", form.licenseType.unwrap()),
    },
    "Send an object with the student's details",
  ),
  completed_on: z
    .string(SEND.date)
    .regex(/^\d{4}-\d{2}-\d{2}$/, SEND.date)
    .pipe(form.completionDate),
  attendance_confirmed: z.literal(true, "Send true once the student confirms that they attended the course"),
  // Which questions and options exist is checked against the course's quiz
  // (answersFromIds, lib/api/quiz.ts).
  answers: z.array(
    z.object(
      {
        question_id: z.string('Send the question_id of each answer as text, such as "q1"'),
        answer: z.string('Send the answer as text: "true", "false" or an option id such as "a"'),
      },
      SEND.answers,
    ),
    SEND.answers,
  ),
});

export type Submission = {
  attemptId: string;
  courseId: string;
  quizVersion: string;
  attendee: AttemptAttendee;
  completedOn: string;
  answers: { question_id: string; answer: string }[];
};

// A certificate quiz always has five questions (certificateQuizSchema).
const QUESTION_ID = /^q[1-5]$/;

/**
 * The path up to the first list index, so a bad list entry names its list. A
 * bad answer names its question instead, as in answersFromIds, when its entry
 * says which one it is.
 */
function fieldName(path: PropertyKey[], body: unknown): string {
  const index = path.findIndex((part) => typeof part === "number");
  if (index === -1) return path.join(".");
  const list = path.slice(0, index).join(".");
  if (list === "answers" && path.at(-1) === "answer") {
    // This path exists only when answers is a list and the entry an object.
    const { answers } = body as { answers: { question_id?: unknown }[] };
    const id = answers[path[index] as number]?.question_id;
    if (typeof id === "string" && QUESTION_ID.test(id)) return `answers.${id}`;
  }
  return list;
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
    const messages = (fields[fieldName(issue.path, body)] ??= []);
    if (!messages.includes(issue.message)) messages.push(issue.message);
  }
  return { ok: false, fields };
}
