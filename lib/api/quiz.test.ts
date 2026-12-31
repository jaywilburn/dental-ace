import { beforeAll, describe, expect, it } from "vitest";
import type { QuizQuestion } from "@/lib/forms/application/schemas";
import { answersFromIds, publicQuestions, quizVersion } from "@/lib/api/quiz";

beforeAll(() => {
  process.env.SESSION_SECRET = "test-secret-test-secret-test-secret-1234";
});

const questions: QuizQuestion[] = [
  { type: "TF", question: "Gloves are required.", correctAnswer: "True" },
  { type: "TF", question: "Masks are optional.", correctAnswer: "False" },
  { type: "MC", question: "Pick the first one.", options: ["one", "two", "three", "four"], correctIndex: 0 },
  { type: "MC", question: "Pick the second one.", options: ["one", "two", "three", "four"], correctIndex: 1 },
  { type: "MC", question: "Pick the fourth one.", options: ["one", "two", "three", "four"], correctIndex: 3 },
];

const given = [
  { question_id: "q1", answer: "true" },
  { question_id: "q2", answer: "false" },
  { question_id: "q3", answer: "a" },
  { question_id: "q4", answer: "b" },
  { question_id: "q5", answer: "d" },
];

/** The quiz with one question replaced. */
function withQuestion(index: number, change: object): QuizQuestion[] {
  return questions.map((q, i) => (i === index ? ({ ...q, ...change } as QuizQuestion) : q));
}

describe("quizVersion", () => {
  it("is 32 hex characters and stable for the same quiz", () => {
    expect(quizVersion(questions)).toMatch(/^[0-9a-f]{32}$/);
    expect(quizVersion(structuredClone(questions))).toBe(quizVersion(questions));
  });

  it("versions differ when a question, an option or a correct answer changes", () => {
    const versions = [
      questions,
      withQuestion(0, { question: "Gloves are not required." }),
      withQuestion(2, { options: ["one", "two", "three", "five"] }),
      withQuestion(1, { correctAnswer: "True" }),
      withQuestion(4, { correctIndex: 2 }),
    ].map(quizVersion);
    expect(new Set(versions).size).toBe(versions.length);
  });

  it("the version ignores stored key order", () => {
    // Postgres JSONB does not keep the order keys were written in.
    const reordered = questions.map(
      (q) => Object.fromEntries(Object.entries(q).reverse()) as QuizQuestion,
    );
    expect(quizVersion(reordered)).toBe(quizVersion(questions));
  });

  it("depends on the server secret, so answers cannot be guessed from it", () => {
    const before = quizVersion(questions);
    const secret = process.env.SESSION_SECRET;
    process.env.SESSION_SECRET = "another-secret-another-secret-another-1";
    try {
      expect(quizVersion(questions)).not.toBe(before);
    } finally {
      process.env.SESSION_SECRET = secret;
    }
  });
});

describe("publicQuestions", () => {
  it("public questions carry no correctAnswer or correctIndex", () => {
    const shown = publicQuestions(questions);
    expect(JSON.stringify(shown)).not.toMatch(/correct/i);
    expect(shown.map((q) => q.id)).toEqual(["q1", "q2", "q3", "q4", "q5"]);
    expect(shown[0]).toEqual({ id: "q1", type: "true_false", text: "Gloves are required." });
    expect(shown[2]).toEqual({
      id: "q3",
      type: "multiple_choice",
      text: "Pick the first one.",
      options: [
        { id: "a", text: "one" },
        { id: "b", text: "two" },
        { id: "c", text: "three" },
        { id: "d", text: "four" },
      ],
    });
  });
});

describe("answersFromIds", () => {
  it("maps answers sent in any order", () => {
    expect(answersFromIds(questions, [...given].reverse())).toEqual({
      ok: true,
      answers: [
        { type: "TF", answer: "True" },
        { type: "TF", answer: "False" },
        { type: "MC", answer: 0 },
        { type: "MC", answer: 1 },
        { type: "MC", answer: 3 },
      ],
    });
  });

  function rejectedKeys(sent: typeof given): string[] {
    const result = answersFromIds(questions, sent);
    expect(result.ok).toBe(false);
    return result.ok ? [] : Object.keys(result.fields);
  }

  it("rejects a missing, repeated or unknown question, and an unknown option", () => {
    expect(rejectedKeys(given.filter((a) => a.question_id !== "q3"))).toEqual(["answers.q3"]);
    expect(rejectedKeys([...given, { question_id: "q4", answer: "b" }])).toEqual(["answers.q4"]);
    expect(rejectedKeys([...given, { question_id: "q9", answer: "a" }])).toEqual(["answers"]);
    for (const answer of ["e", "A", "", "true", "constructor"]) {
      const sent = given.map((a) => (a.question_id === "q5" ? { ...a, answer } : a));
      expect(rejectedKeys(sent)).toEqual(["answers.q5"]);
    }
    for (const answer of ["yes", "True", "a"]) {
      const sent = given.map((a) => (a.question_id === "q1" ? { ...a, answer } : a));
      expect(rejectedKeys(sent)).toEqual(["answers.q1"]);
    }
  });

  it("reports every bad question at once", () => {
    expect(rejectedKeys([{ question_id: "q1", answer: "maybe" }])).toEqual([
      "answers.q1",
      "answers.q2",
      "answers.q3",
      "answers.q4",
      "answers.q5",
    ]);
  });
});
