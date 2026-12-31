import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseSubmission } from "@/lib/api/submission-schema";

/** The request body in the design spec, with all five answers. */
function body(change: object = {}, student: object = {}) {
  return {
    attempt_id: "aroms-84213-1",
    course_id: "ACE-2026-00062",
    quiz_version: "9f2c",
    student: {
      name: "Jane Doe",
      email: "Jane@example.com",
      license_states: ["TX"],
      license_number: "12345",
      license_type: "DDS",
      ...student,
    },
    completed_on: "2027-01-15",
    attendance_confirmed: true,
    answers: ["true", "false", "a", "b", "d"].map((answer, i) => ({ question_id: `q${i + 1}`, answer })),
    ...change,
  };
}

function fieldsOf(input: unknown): Record<string, string[]> {
  const result = parseSubmission(input);
  expect(result.ok).toBe(false);
  return result.ok ? {} : result.fields;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2027-01-15T18:00:00Z"));
});
afterEach(() => vi.useRealTimers());

describe("parseSubmission", () => {
  it("accepts the spec's example body", () => {
    expect(parseSubmission(body())).toEqual({
      ok: true,
      data: {
        attemptId: "aroms-84213-1",
        courseId: "ACE-2026-00062",
        quizVersion: "9f2c",
        attendee: {
          name: "Jane Doe",
          email: "Jane@example.com", // kept as entered: it is the recipient
          licenseNumber: "12345",
          licenseType: "DDS",
          licenseStates: ["TX"],
        },
        completedOn: "2027-01-15",
        answers: body().answers,
      },
    });
  });

  it("names an empty attempt_id, course_id or quiz_version, and says what to send", () => {
    expect(fieldsOf(body({ attempt_id: "", course_id: "", quiz_version: "" }))).toEqual({
      attempt_id: ["Send your own ID for this quiz submission, as text"],
      course_id: ["Send the course's DentalACE number as text"],
      quiz_version: ["Send the quiz_version from the course response, as text"],
    });
  });

  it("leaves license_number and license_type optional, and ignores unknown fields", () => {
    const result = parseSubmission(
      body({ extra: 1, passed: true }, { license_number: undefined, license_type: undefined, nickname: "J" }),
    );
    expect(result).toMatchObject({ ok: true, data: { attendee: { licenseNumber: null, licenseType: null } } });
    expect(JSON.stringify(result)).not.toMatch(/extra|nickname|passed/);
  });

  it("reads a null or blank license_number and license_type as not given", () => {
    for (const blank of [null, "", "   "]) {
      expect(parseSubmission(body({}, { license_number: blank, license_type: blank }))).toMatchObject({
        ok: true,
        data: { attendee: { licenseNumber: null, licenseType: null } },
      });
    }
    expect(Object.keys(fieldsOf(body({}, { license_number: 12345 })))).toEqual(["student.license_number"]);
  });

  it("uppercases tx, accepts the province ON and rejects ZZ on student.license_states", () => {
    expect(parseSubmission(body({}, { license_states: ["tx", "ON", "TX"] }))).toMatchObject({
      ok: true,
      data: { attendee: { licenseStates: ["TX", "ON"] } },
    });
    for (const license_states of [["ZZ"], ["TX", "ZZ"], ["Texas"], [], "TX", [1]]) {
      expect(Object.keys(fieldsOf(body({}, { license_states })))).toEqual(["student.license_states"]);
    }
  });

  it("rejects control characters in student.name and attempt_id", () => {
    expect(Object.keys(fieldsOf(body({ attempt_id: "a\u0000" }, { name: "Jane\nDoe" })))).toEqual([
      "attempt_id",
      "student.name",
    ]);
    expect(Object.keys(fieldsOf(body({}, { name: "Jane \ud800", license_number: "1\u0007" })))).toEqual([
      "student.name",
      "student.license_number",
    ]);
    // Even at the ends, where trimming would otherwise hide them.
    expect(Object.keys(fieldsOf(body({}, { name: "Jane Doe\n" })))).toEqual(["student.name"]);
  });

  it("rejects null, [], a string and {} without throwing", () => {
    for (const input of [null, undefined, [], "text", 7]) {
      expect(fieldsOf(input)).toEqual({ body: ["Send a JSON object."] });
    }
    expect(Object.keys(fieldsOf({}))).toEqual([
      "attempt_id",
      "course_id",
      "quiz_version",
      "student",
      "completed_on",
      "attendance_confirmed",
      "answers",
    ]);
  });

  it("requires attendance_confirmed to be true and limits attempt_id to 100 characters", () => {
    for (const attendance_confirmed of [false, "true", undefined]) {
      expect(Object.keys(fieldsOf(body({ attendance_confirmed })))).toEqual(["attendance_confirmed"]);
    }
    expect(parseSubmission(body({ attempt_id: "x".repeat(100) })).ok).toBe(true);
    for (const attempt_id of ["", "x".repeat(101), 84213]) {
      expect(Object.keys(fieldsOf(body({ attempt_id })))).toEqual(["attempt_id"]);
    }
  });

  it("suggests a fix for jane@gmail.con on student.email", () => {
    expect(fieldsOf(body({}, { email: "jane@gmail.con" }))["student.email"]).toEqual([
      "Check your email address. Did you mean jane@gmail.com?",
    ]);
  });

  it("names completed_on for an impossible or future date, and answers for a malformed one", () => {
    for (const completed_on of ["2027-02-30", "2027-03-01", "01/15/2027"]) {
      expect(Object.keys(fieldsOf(body({ completed_on })))).toEqual(["completed_on"]);
    }
    for (const answers of [null, [null]]) {
      expect(Object.keys(fieldsOf(body({ answers })))).toEqual(["answers"]);
    }
  });

  it("names the question of an answer that is missing or not text", () => {
    const [, ...good] = body().answers;
    const message = 'Send the answer as text: "true", "false" or an option id such as "a"';
    for (const answer of [true, 1, null, undefined, ["a"], {}]) {
      expect(fieldsOf(body({ answers: [{ question_id: "q1", answer }, ...good] }))).toEqual({
        "answers.q1": [message],
      });
    }
    // Each question once, however often it was sent.
    expect(
      fieldsOf(body({ answers: ["q2", "q5", "q2"].map((question_id) => ({ question_id, answer: false })) })),
    ).toEqual({ "answers.q2": [message], "answers.q5": [message] });
  });

  it("reports an answer under answers when its question_id names no question", () => {
    for (const question_id of [undefined, null, 1, "", "q6", "q12", "Q1", "__proto__", "q1\n"]) {
      expect(Object.keys(fieldsOf(body({ answers: [{ question_id, answer: true }] })))).toEqual(["answers"]);
    }
  });

  it("tells the caller in plain words what to send for a missing, null or wrongly typed field", () => {
    const optional = ["student.license_number", "student.license_type"];
    const wrong: Record<string, unknown[]> = {
      attempt_id: [1, true, [], {}],
      course_id: [1, true, [], {}],
      quiz_version: [1, true, [], {}],
      student: ["Jane Doe", 1, true, []],
      "student.name": [1, true, [], {}],
      "student.email": [1, true, [], {}],
      "student.license_states": ["TX", 1, true, {}, [1], [null]],
      "student.license_number": [1, true, [], {}],
      "student.license_type": [1, true, [], {}],
      completed_on: [20270115, true, [], {}, "01/15/2027"],
      attendance_confirmed: ["true", 1, false, [], {}],
      answers: ["true", 1, true, {}, [null], ["true"], [{}], [{ answer: "a" }]],
    };
    for (const [field, values] of Object.entries(wrong)) {
      const missing = optional.includes(field) ? [] : [undefined, null];
      for (const value of [...missing, ...values]) {
        const name = field.replace("student.", "");
        const fields = fieldsOf(name === field ? body({ [name]: value }) : body({}, { [name]: value }));
        const label = `${field} = ${JSON.stringify(value)}`;
        expect(Object.keys(fields), label).toEqual([field]);
        for (const message of fields[field]!) {
          expect(message, label).toMatch(/^Send /);
          expect(message, label).not.toMatch(/invalid input|expected/i);
        }
      }
    }
  });
});
