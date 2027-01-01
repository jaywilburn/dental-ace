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

import { POST as signIn } from "@/app/api/v1/auth/token/route";
import { GET as getCertificate } from "@/app/api/v1/certificates/[id]/route";
import { POST as submitQuiz } from "@/app/api/v1/certificates/route";
import { GET as getCourse } from "@/app/api/v1/courses/[courseId]/route";
import { signApiToken } from "@/lib/api/access-token";
import { generateCredential } from "@/lib/api/credential-secret";
import { API_OPERATIONS, openApiDocument, resolveSchema, type OperationId, type Schema } from "@/lib/api/openapi";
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
    const documented = new Set<string>();
    for (const id of Object.keys(API_OPERATIONS) as OperationId[]) {
      for (const [status, response] of Object.entries(operation(id).responses)) {
        if (Number(status) < 400) continue;
        for (const code of Object.keys(response.content["application/json"].examples!)) {
          documented.add(`${id === "signIn" ? "sign-in" : "call"} ${code} ${status}`);
        }
      }
    }
    expect([...documented].sort()).toEqual(
      [
        ...Object.entries(SIGN_IN_ERRORS).map(([code, status]) => `sign-in ${code} ${status}`),
        ...Object.entries(API_ERRORS).map(([code, [status]]) => `call ${code} ${status}`),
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
});

describe("the API's real answers match the OpenAPI file", () => {
  it("sign-in", async () => {
    await check("signIn", 200, calls.signIn());
    mode = "TEST";
    expect(await check("signIn", 200, calls.signIn())).toHaveProperty("test", true);
    await check("signIn", 400, calls.signIn({ client_id: "" }));
    await check("signIn", 400, calls.signIn({ grant_type: "password" }));
    await check("signIn", 401, calls.signIn({ client_secret: "dacesk_wrong" }));
    for (let i = 0; i < 20; i++) await calls.signIn();
    await check("signIn", 429, calls.signIn());
  });

  it("a course", async () => {
    await check("getCourse", 200, calls.getCourse());
    await check("getCourse", 401, calls.getCourse(undefined, {}));
    await check("getCourse", 404, calls.getCourse("ACE-NONE"));
    db.courses = [courseRow({ expiresAt: new Date("2020-01-01") })];
    await check("getCourse", 409, calls.getCourse());
    mode = "TEST";
    db.courses = [courseRow()];
    expect(await check("getCourse", 200, calls.getCourse())).toHaveProperty("test", true);
    db.courses = [courseRow({ quizQuestions: [] })];
    await check("getCourse", 409, calls.getCourse());
  });

  it("a live submission: fail, repeated fail, pass, repeated pass", async () => {
    expect(await check("submitQuiz", 200, calls.submitQuiz(WRONG))).toHaveProperty("questions");
    expect(await check("submitQuiz", 200, calls.submitQuiz(WRONG))).not.toHaveProperty("questions");
    await check("submitQuiz", 201, calls.submitQuiz({ attempt_id: "try-2" }));
    const again = await check("submitQuiz", 200, calls.submitQuiz({ attempt_id: "try-2" }));
    expect(again.already_issued).toBe(true);
  });

  it("a refused submission", async () => {
    await check("submitQuiz", 422, calls.submitQuiz({ student: null }));
    await check("submitQuiz", 422, calls.submitQuiz({ answers: [] }));
    await check("submitQuiz", 401, calls.submitQuiz({}, {}));
    await check("submitQuiz", 404, calls.submitQuiz({ course_id: "ACE-NONE" }));
    await check("submitQuiz", 409, calls.submitQuiz({ quiz_version: "old" }));
    db.companies = [companyRow({ certBalance: 0 })];
    const empty = await check("submitQuiz", 409, calls.submitQuiz());
    expect(empty.error.code).toBe("no_certificates_available");
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.credential.mockRejectedValue(new Error("down"));
    await check("submitQuiz", 500, calls.submitQuiz());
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
    await check("getCertificate", 404, calls.getCertificate("nope"));
    mode = "TEST";
    await check("getCertificate", 200, calls.getCertificate(SAMPLE_CERTIFICATE_ID));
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
