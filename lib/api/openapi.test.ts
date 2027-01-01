import { readdirSync, readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { CERT_ID, certRow, companyRow, courseRow, db, QUIZ, resetDb } from "@/test/fakes/api-db";

/*
  Keeps the published OpenAPI file honest. The real routes run against an
  in-memory database, and every answer must match what the file says, with no
  field left out of it. Only the edges are mocked, as in submit.test.ts.
*/

const mocks = vi.hoisted(() => {
  // Read while the cases below are being listed, before any beforeAll.
  process.env.SESSION_SECRET = "test-secret-test-secret-test-secret-1234";
  return {
    after: vi.fn(),
    renderCertificatePdf: vi.fn(),
    createSignedUrl: vi.fn(),
    credential: vi.fn(),
  };
});
vi.mock("next/server", async (original) => ({ ...(await original<object>()), after: mocks.after }));
vi.mock("@/lib/prisma", async () => ({
  prisma: {
    ...(await import("@/test/fakes/api-db")).fakePrisma,
    apiCredential: { findUnique: mocks.credential, update: vi.fn(async () => ({})) },
  },
}));
vi.mock("@/lib/pdf/certificate", () => ({ renderCertificatePdf: mocks.renderCertificatePdf }));
vi.mock("@/lib/storage", () => ({ uploadToStorage: vi.fn(), createSignedUrl: mocks.createSignedUrl }));
vi.mock("@/lib/email/send", () => ({ sendEmail: vi.fn() }));
vi.mock("@/lib/attend/cert-waitlist-live", () => ({ recordBlockedVisitNow: vi.fn() }));
vi.mock("@/lib/attend/lockout-notify", () => ({ notifyAttendeeLockedOut: vi.fn() }));
vi.mock("@/lib/notifications/balance-alerts-live", () => ({ queueBalanceCrossingAlert: vi.fn() }));

import { GET as download } from "@/app/(marketing)/developers/openapi.json/route";
import { POST as signIn } from "@/app/api/v1/auth/token/route";
import { GET as getCertificate } from "@/app/api/v1/certificates/[id]/route";
import { POST as submitQuiz } from "@/app/api/v1/certificates/route";
import { GET as getCourse } from "@/app/api/v1/courses/[courseId]/route";
import { signApiToken } from "@/lib/api/access-token";
import { generateCredential } from "@/lib/api/credential-secret";
import { CALL_LIMIT, SIGN_IN_LIMIT } from "@/lib/api/limits";
import { API_OPERATIONS, openApiDocument, resolveSchema, type OperationId, type Schema } from "@/lib/api/openapi";
import { fieldsOf } from "@/lib/api/openapi-fields";
import { quizVersion } from "@/lib/api/quiz";
import { API_ERRORS, SIGN_IN_ERRORS } from "@/lib/api/respond";
import { SAMPLE_CERTIFICATE_ID } from "@/lib/api/sample";
import { parseSubmission, submissionSchema } from "@/lib/api/submission-schema";
import { JURISDICTION_CODES } from "@/lib/protrack/reference";
import { __resetRateLimit } from "@/lib/rate-limit";

const FILE = "docs/api/openapi-v1.json";
const TODAY = new Date().toISOString().slice(0, 10);

/** Forbids fields the schema does not list, which the published file allows. */
function strict(schema: Schema): Schema {
  const out: Schema = { ...schema };
  if (schema.properties) {
    out.properties = Object.fromEntries(Object.entries(schema.properties).map(([k, v]) => [k, strict(v)]));
    out.additionalProperties = false;
  }
  if (schema.items) out.items = strict(schema.items);
  if (schema.oneOf) out.oneOf = schema.oneOf.map(strict);
  return out;
}

const validator = (schema: Schema) =>
  z.fromJSONSchema(strict(resolveSchema(schema)) as Parameters<typeof z.fromJSONSchema>[0]);

function operation(id: OperationId) {
  const { path, method } = API_OPERATIONS[id];
  return openApiDocument.paths[path]![method]!;
}

function expectDocumented(id: OperationId, status: number, body: unknown) {
  const response = operation(id).responses[String(status)];
  expect(response, `${id} has no documented ${status}`).toBeDefined();
  const result = validator(response!.content["application/json"].schema).safeParse(body);
  expect(result.error?.issues ?? [], `${id} ${status}: ${JSON.stringify(body)}`).toEqual([]);
  if (status < 400) return;
  // The error schema allows every code, so check that this call lists this one.
  const { error } = body as { error: string | { code: string } };
  const code = typeof error === "string" ? error : error.code;
  expect(documentedErrors(id), `${id} does not list ${code} at ${status}`).toContain(`${status} ${code}`);
}

/** The errors a call lists, such as "409 course_closed". */
function documentedErrors(id: OperationId): string[] {
  return Object.entries(operation(id).responses)
    .filter(([status]) => Number(status) >= 400)
    .flatMap(([status, response]) =>
      Object.keys(response.content["application/json"].examples!).map((code) => `${status} ${code}`),
    );
}

const credential = generateCredential("LIVE");
let mode: "LIVE" | "TEST";

const auth = () => ({ authorization: `Bearer ${signApiToken("cred-1")}` });
const request = (init: RequestInit = {}) => new Request("http://localhost:3000/api/v1", init);

const calls = {
  signIn: (change: object = {}) =>
    signIn(
      request({
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          grant_type: "client_credentials",
          client_id: credential.clientId,
          client_secret: credential.secret,
          ...change,
        }),
      }),
    ),
  getCourse: (courseId = "ACE-2026-00062", headers: HeadersInit = auth()) =>
    getCourse(request({ headers }), { params: Promise.resolve({ courseId }) }),
  getCertificate: (id = CERT_ID, headers: HeadersInit = auth()) =>
    getCertificate(request({ headers }), { params: Promise.resolve({ id }) }),
  submitQuiz: (change: object = {}, headers: HeadersInit = auth()) =>
    submitQuiz(request({ method: "POST", headers, body: JSON.stringify(submission(change)) })),
};

const answers = (given: string[]) => given.map((answer, i) => ({ question_id: `q${i + 1}`, answer }));
const WRONG = { answers: answers(["true", "false", "b", "c", "a"]) };

function submission(change: object = {}) {
  return {
    attempt_id: "try-1",
    course_id: "ACE-2026-00062",
    quiz_version: quizVersion(QUIZ),
    student: { name: "Jane Doe", email: "jane@example.com", license_states: ["TX"] },
    completed_on: TODAY,
    attendance_confirmed: true,
    answers: answers(["true", "false", "a", "b", "d"]),
    ...change,
  };
}

/** Checks a real answer against the file, and returns it. */
async function check<K extends OperationId>(id: K, status: number, answer: Promise<Response>) {
  const res = await answer;
  const body = await res.json();
  expect(res.status, JSON.stringify(body)).toBe(status);
  expectDocumented(id, status, body);
  for (const name of Object.keys(operation(id).responses[String(status)]!.headers ?? {})) {
    expect(Number(res.headers.get(name)), name).toBeGreaterThanOrEqual(1);
  }
  return body;
}

beforeEach(() => {
  resetDb();
  mode = "LIVE";
  mocks.credential.mockImplementation(async () => ({
    id: "cred-1",
    companyId: "company-1",
    secretHash: credential.secretHash,
    mode,
    revokedAt: null,
  }));
  mocks.renderCertificatePdf.mockResolvedValue(Buffer.from("PDF-BYTES"));
  mocks.createSignedUrl.mockImplementation(async (_kind: string, path: string) => `https://files.test/${path}`);
});
afterEach(() => {
  vi.resetAllMocks();
  vi.restoreAllMocks();
  __resetRateLimit();
});

describe("the OpenAPI file", () => {
  it(`is saved in ${FILE}`, async () => {
    // To update the file after a change: pnpm build:api-docs
    await expect(`${JSON.stringify(openApiDocument, null, 2)}\n`).toMatchFileSnapshot(`../../${FILE}`);
  });

  it("lists every route and method under /api/v1, and no others", () => {
    const files = readdirSync("app/api/v1", { recursive: true, encoding: "utf8" });
    const routes = files.filter((file) => /(^|\/)route\.ts$/.test(file)).flatMap((file) => {
      const path = `/${file}`.replace(/\/route\.ts$/, "").replace(/\[\w+\]/g, "{}");
      const methods = readFileSync(`app/api/v1/${file}`, "utf8").matchAll(
        /export (?:const|(?:async )?function) (GET|POST|PUT|PATCH|DELETE)\b/g,
      );
      return [...methods].map(([, method]) => `${method} ${path}`);
    });
    const documented = Object.entries(openApiDocument.paths).flatMap(([path, methods]) =>
      Object.keys(methods).map((method) => `${method.toUpperCase()} ${path.replace(/\{\w+\}/g, "{}")}`),
    );
    expect(routes).toHaveLength(4);
    expect(documented.sort()).toEqual(routes.sort());
  });

  it("documents every error code at its real status", () => {
    const documented = new Set(
      (Object.keys(API_OPERATIONS) as OperationId[]).flatMap((id) =>
        documentedErrors(id).map((error) => `${id === "signIn" ? "sign-in" : "call"} ${error}`),
      ),
    );
    expect([...documented].sort()).toEqual(
      [
        ...Object.entries(SIGN_IN_ERRORS).map(([code, status]) => `sign-in ${status} ${code}`),
        ...Object.entries(API_ERRORS).map(([code, [status]]) => `call ${status} ${code}`),
      ].sort(),
    );
  });

  it("gives only examples that match its own schemas", () => {
    for (const id of Object.keys(API_OPERATIONS) as OperationId[]) {
      const op = operation(id);
      for (const [status, response] of Object.entries(op.responses)) {
        const { example, examples } = response.content["application/json"];
        const values = example ? [example] : Object.values(examples!).map((e) => e.value);
        expect(values.length).toBeGreaterThan(0);
        for (const value of values) expectDocumented(id, Number(status), value);
      }
      for (const content of Object.values(op.requestBody?.content ?? {})) {
        expect(validator(content.schema).safeParse(content.example).error?.issues ?? []).toEqual([]);
      }
    }
  });

  it("is checked by a validator that notices a missing, a wrong and an extra field", () => {
    const schema = operation("getCertificate").responses["200"]!.content["application/json"];
    const good = schema.example as Record<string, unknown>;
    const rest = { ...good };
    delete rest.provider;
    for (const bad of [rest, { ...good, ce_hours: "1" }, { ...good, surprise: 1 }]) {
      expect(validator(schema.schema).safeParse(bad).success).toBe(false);
    }
  });

  it("names no real provider", () => {
    expect(JSON.stringify(openApiDocument)).not.toMatch(/AROMS/i);
  });

  it("gives every fixed value a type, which some code generators need", () => {
    const untyped: string[] = [];
    JSON.stringify(openApiDocument, (key, value) => {
      if (value && typeof value === "object" && "const" in value && value.type !== typeof value.const) untyped.push(key);
      return value;
    });
    expect(untyped).toEqual([]);
  });

  it("is what /developers/openapi.json serves, hidden from search engines", async () => {
    const res = download();
    expect(await res.json()).toEqual(JSON.parse(JSON.stringify(openApiDocument)));
    expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
  });
});

describe("the API's real answers match the OpenAPI file", () => {
  it("sign-in", async () => {
    await check("signIn", 200, calls.signIn());
    mode = "TEST";
    expect(await check("signIn", 200, calls.signIn())).toHaveProperty("test", true);
  });

  it("a course", async () => {
    await check("getCourse", 200, calls.getCourse());
    mode = "TEST";
    db.companies = [companyRow({ certBalance: 0 })];
    expect(await check("getCourse", 200, calls.getCourse())).toMatchObject({ test: true, accepting_submissions: true });
  });

  it("a live submission: fail, repeated fail, pass, repeated pass", async () => {
    expect(await check("submitQuiz", 200, calls.submitQuiz(WRONG))).toHaveProperty("questions");
    expect(await check("submitQuiz", 200, calls.submitQuiz(WRONG))).not.toHaveProperty("questions");
    await check("submitQuiz", 201, calls.submitQuiz({ attempt_id: "try-2" }));
    const again = await check("submitQuiz", 200, calls.submitQuiz({ attempt_id: "try-2" }));
    expect(again.already_issued).toBe(true);
  });

  it("a test submission", async () => {
    mode = "TEST";
    expect(await check("submitQuiz", 201, calls.submitQuiz())).toHaveProperty("test", true);
    expect(await check("submitQuiz", 200, calls.submitQuiz(WRONG))).toHaveProperty("test", true);
    expect(await check("submitQuiz", 422, calls.submitQuiz({ answers: [] }))).toHaveProperty("test", true);
  });

  it("a certificate, with and without its PDF", async () => {
    db.certs = [certRow()];
    await check("getCertificate", 200, calls.getCertificate());
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.createSignedUrl.mockRejectedValue(new Error("down"));
    expect((await check("getCertificate", 200, calls.getCertificate())).pdf_url).toBeNull();
    mode = "TEST";
    const sample = await check("getCertificate", 200, calls.getCertificate(SAMPLE_CERTIFICATE_ID));
    expect(sample.student_name).toBe("Sample Student");
  });
});

describe("each call really returns every error it lists", () => {
  const databaseDown = () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.credential.mockRejectedValue(new Error("down"));
  };
  const repeat = async (times: number, call: () => Promise<Response>) => {
    for (let i = 0; i < times; i++) await call();
  };
  const closed = () => (db.courses = [courseRow({ expiresAt: new Date("2020-01-01") })]);
  const noQuiz = () => (db.courses = [courseRow({ quizQuestions: [] })]);

  /** What to do first, if anything, and then the call that fails. */
  type Case = { given?: () => unknown; when: () => Promise<Response> };
  const cases: Record<OperationId, Record<string, Case>> = {
    signIn: {
      "400 invalid_request": { when: () => calls.signIn({ client_id: "" }) },
      "400 unsupported_grant_type": { when: () => calls.signIn({ grant_type: "password" }) },
      "401 invalid_client": { when: () => calls.signIn({ client_secret: "dacesk_wrong" }) },
      "429 rate_limited": { given: () => repeat(SIGN_IN_LIMIT.limit, calls.signIn), when: calls.signIn },
      "500 server_error": { given: databaseDown, when: calls.signIn },
    },
    getCourse: {
      "401 invalid_token": { when: () => calls.getCourse(undefined, {}) },
      "404 not_found": { when: () => calls.getCourse("ACE-NONE") },
      "409 course_closed": { given: closed, when: calls.getCourse },
      "409 course_not_ready": { given: noQuiz, when: calls.getCourse },
      "429 rate_limited": { given: () => repeat(CALL_LIMIT.limit, calls.getCourse), when: calls.getCourse },
      "500 server_error": { given: databaseDown, when: calls.getCourse },
    },
    submitQuiz: {
      "401 invalid_token": { when: () => calls.submitQuiz({}, {}) },
      "404 not_found": { when: () => calls.submitQuiz({ course_id: "ACE-NONE" }) },
      "409 course_closed": { given: closed, when: calls.submitQuiz },
      "409 course_not_ready": { given: noQuiz, when: calls.submitQuiz },
      "409 quiz_changed": { when: () => calls.submitQuiz({ quiz_version: "old" }) },
      "409 attempts_exhausted": {
        given: async () => {
          for (const attempt_id of ["a", "b", "c"]) await calls.submitQuiz({ ...WRONG, attempt_id });
        },
        when: calls.submitQuiz,
      },
      "409 no_certificates_available": {
        given: () => (db.companies = [companyRow({ certBalance: 0 })]),
        when: calls.submitQuiz,
      },
      "409 attempt_id_reused": {
        given: () => calls.submitQuiz(WRONG),
        when: () => calls.submitQuiz({ student: { ...submission().student, email: "john@example.com" } }),
      },
      "422 invalid_request": { when: () => calls.submitQuiz({ student: null }) },
      "429 rate_limited": { given: () => repeat(CALL_LIMIT.limit, calls.getCourse), when: calls.submitQuiz },
      "500 server_error": { given: databaseDown, when: calls.submitQuiz },
    },
    getCertificate: {
      "401 invalid_token": { when: () => calls.getCertificate(undefined, {}) },
      "404 not_found": { when: () => calls.getCertificate("nope") },
      "429 rate_limited": { given: () => repeat(CALL_LIMIT.limit, calls.getCourse), when: calls.getCertificate },
      "500 server_error": { given: databaseDown, when: calls.getCertificate },
    },
  };

  describe.each(Object.keys(API_OPERATIONS) as OperationId[])("%s", (id) => {
    it("has a case below for each one", () => {
      expect(Object.keys(cases[id]).sort()).toEqual(documentedErrors(id).sort());
    });

    it.each(Object.entries(cases[id]))("%s", async (error, { given, when }) => {
      await given?.();
      const [status, code] = error.split(" ");
      const body = await check(id, Number(status), when());
      expect(id === "signIn" ? body.error : body.error.code).toBe(code);
    });
  });
});

describe("the fields on /developers", () => {
  const typeOf = (schema: Schema) => Object.fromEntries(fieldsOf(resolveSchema(schema)).map((f) => [f.name, f.type]));

  it("show the limits on what a provider sends", () => {
    expect(typeOf(operation("submitQuiz").requestBody!.content["application/json"]!.schema)).toMatchObject({
      attempt_id: "string, up to 100 characters",
      course_id: "string",
      "student.name": "string, 2 to 200 characters",
      "student.email": "email, up to 200 characters",
      "student.license_states": "list of 1 to 10 strings",
      "student.license_number": "string or null, up to 100 characters",
      completed_on: "date",
      attendance_confirmed: "true",
      answers: "list of 5 objects",
      "answers[].answer": "string",
    });
  });

  it("describe what a provider gets", () => {
    const [failed] = operation("submitQuiz").responses["200"]!.content["application/json"].schema.oneOf!;
    expect(typeOf(failed!)).toMatchObject({ result: '"failed"', questions: "list of objects", "questions[].correct": "boolean" });
    expect(typeOf(operation("getCertificate").responses["200"]!.content["application/json"].schema)).toMatchObject({
      issued_at: "date and time",
      pdf_url: "string or null",
    });
  });
});

describe("the submission rules match the OpenAPI file", () => {
  const schema = resolveSchema(operation("submitQuiz").requestBody!.content["application/json"]!.schema);

  it("has the same fields, and the same ones required", () => {
    const shape = (s: Schema): unknown =>
      s.items
        ? [shape(s.items)]
        : s.properties
          ? {
              required: [...(s.required ?? [])].sort(),
              fields: Object.fromEntries(
                Object.entries(s.properties)
                  .sort(([a], [b]) => a.localeCompare(b))
                  .map(([k, v]) => [k, shape(v)]),
              ),
            }
          : "value";
    expect(shape(schema)).toEqual(shape(z.toJSONSchema(submissionSchema, { io: "input" }) as Schema));
  });

  const student = submission().student;
  const withStudent = (change: object) => submission({ student: { ...student, ...change } });
  const without = (field: string) => {
    const body: Record<string, unknown> = submission();
    delete body[field];
    return body;
  };

  it.each([
    ["the plain submission", submission(), true],
    ["a 100-character attempt_id", submission({ attempt_id: "a".repeat(100) }), true],
    ["a 101-character attempt_id", submission({ attempt_id: "a".repeat(101) }), false],
    ["an empty attempt_id", submission({ attempt_id: "" }), false],
    ["a numeric attempt_id", submission({ attempt_id: 1 }), false],
    ["an empty course_id", submission({ course_id: "" }), false],
    ["an empty quiz_version", submission({ quiz_version: "" }), false],
    ["no quiz_version", without("quiz_version"), false],
    ["no answers", without("answers"), false],
    ["a 2-character name", withStudent({ name: "Jo" }), true],
    ["a 1-character name", withStudent({ name: "J" }), false],
    ["a 200-character name", withStudent({ name: "a".repeat(200) }), true],
    ["a 201-character name", withStudent({ name: "a".repeat(201) }), false],
    ["a bad email", withStudent({ email: "jane" }), false],
    ["a 201-character email", withStudent({ email: `${"a".repeat(189)}@example.com` }), false],
    ["a Canadian province", withStudent({ license_states: ["ON"] }), true],
    ["no state", withStudent({ license_states: [] }), false],
    ["an unknown state", withStudent({ license_states: ["ZZ"] }), false],
    ["11 states", withStudent({ license_states: JURISDICTION_CODES.slice(0, 11) }), false],
    ["a 100-character license number", withStudent({ license_number: "1".repeat(100) }), true],
    ["a 101-character license number", withStudent({ license_number: "1".repeat(101) }), false],
    ["a numeric license number", withStudent({ license_number: 1 }), false],
    ["a null license number", withStudent({ license_number: null }), true],
    ["another license type", withStudent({ license_type: "EFDA" }), true],
    ["a 101-character license type", withStudent({ license_type: "a".repeat(101) }), false],
    ["a date in another format", submission({ completed_on: "12/15/2026" }), false],
    ["a date that does not exist", submission({ completed_on: "2026-02-30" }), false],
    ["attendance not confirmed", submission({ attendance_confirmed: false }), false],
    ["true instead of \"true\"", submission({ answers: [{ question_id: "q1", answer: true }] }), false],
  ])("agrees with the API about %s", (_name, body, accepted) => {
    expect(parseSubmission(body).ok, "the API").toBe(accepted);
    expect(validator(schema).safeParse(body).success, "the file").toBe(accepted);
  });
});
