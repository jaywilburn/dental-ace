import "server-only";
import { createHmac } from "node:crypto";
import { certificateQuizSchema } from "@/lib/admin/course-quiz-status";
import type { AttendeeAnswer } from "@/lib/attend/scoring";
import { sessionSecret } from "@/lib/auth/session-secret";
import type { QuizQuestion } from "@/lib/forms/application/schemas";

/*
  A stored quiz as the provider certificate API shows and reads it: questions
  and options are named by ID, correct answers never leave the server, and
  quiz_version tells a submission apart from one made against an older quiz.
*/

const OPTION_IDS = ["a", "b", "c", "d"];
const TRUE_FALSE: Record<string, "True" | "False"> = { true: "True", false: "False" };

export type PublicQuestion =
  | { id: string; type: "true_false"; text: string }
  | { id: string; type: "multiple_choice"; text: string; options: { id: string; text: string }[] };

export const questionId = (index: number) => `q${index + 1}`;

/*
  Keyed, because there are only 256 possible answer keys for a quiz: anyone
  could try them all against a plain hash. Parsing first fixes the key order,
  which the database does not keep.
*/
export function quizVersion(questions: QuizQuestion[]): string {
  return createHmac("sha256", sessionSecret())
    .update(`quizversion:${JSON.stringify(certificateQuizSchema.parse(questions))}`)
    .digest("hex")
    .slice(0, 32);
}

export function publicQuestions(questions: QuizQuestion[]): PublicQuestion[] {
  return questions.map((q, i) =>
    q.type === "TF"
      ? { id: questionId(i), type: "true_false", text: q.question }
      : {
          id: questionId(i),
          type: "multiple_choice",
          text: q.question,
          options: q.options.map((text, j) => ({ id: OPTION_IDS[j]!, text })),
        },
  );
}

function toAnswer(question: QuizQuestion, answer: string): AttendeeAnswer | null {
  if (question.type === "TF") {
    return Object.hasOwn(TRUE_FALSE, answer) ? { type: "TF", answer: TRUE_FALSE[answer]! } : null;
  }
  const index = OPTION_IDS.indexOf(answer);
  return index === -1 ? null : { type: "MC", answer: index };
}

/** Answers matched by ID, returned in the quiz's own order for scoring. */
export function answersFromIds(
  questions: QuizQuestion[],
  given: { question_id: string; answer: string }[],
): { ok: true; answers: AttendeeAnswer[] } | { ok: false; fields: Record<string, string[]> } {
  const fields: Record<string, string[]> = {};
  const answers: AttendeeAnswer[] = [];

  questions.forEach((question, i) => {
    const id = questionId(i);
    const sent = given.filter((a) => a.question_id === id);
    const answer = sent.length === 1 ? toAnswer(question, sent[0]!.answer) : null;
    if (answer) {
      answers.push(answer);
      return;
    }
    const problem =
      sent.length === 0
        ? "Answer this question."
        : sent.length > 1
          ? "Answer this question only once."
          : question.type === "TF"
            ? 'Answer "true" or "false".'
            : 'Answer with an option id: "a", "b", "c" or "d".';
    fields[`answers.${id}`] = [problem];
  });

  const ids = new Set(questions.map((_, i) => questionId(i)));
  if (given.some((a) => !ids.has(a.question_id))) {
    fields.answers = ["An answer names a question that is not in this quiz."];
  }

  return Object.keys(fields).length > 0 ? { ok: false, fields } : { ok: true, answers };
}
