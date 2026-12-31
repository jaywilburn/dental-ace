import { createHash } from "node:crypto";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { certRow, companyRow, courseRow, db, QUIZ, resetDb } from "@/test/fakes/api-db";

/*
  Test mode, run through the real gate, grading and responses. Every Prisma
  access is recorded, so a write or a certificate lookup made for a TEST caller
  shows up, whichever method it uses.
*/

beforeAll(() => {
  process.env.SESSION_SECRET = "test-secret-test-secret-test-secret-1234";
});

const mocks = vi.hoisted(() => ({
  after: vi.fn(),
  renderCertificatePdf: vi.fn(),
  uploadToStorage: vi.fn(),
  createSignedUrl: vi.fn(),
  sendEmail: vi.fn(),
  recordBlockedVisitNow: vi.fn(),
  notifyAttendeeLockedOut: vi.fn(),
  queueBalanceCrossingAlert: vi.fn(),
  recordCourseAttempt: vi.fn(),
}));
const prisma = vi.hoisted(() => ({
  uses: [] as string[],
  credential: {} as Record<string, unknown>,
}));
vi.mock("next/server", async (original) => ({ ...(await original<object>()), after: mocks.after }));
vi.mock("@/lib/prisma", async () => {
  const { fakePrisma } = await import("@/test/fakes/api-db");
  const client = {
    ...fakePrisma,
    apiCredential: { findUnique: async () => prisma.credential, update: async () => ({}) },
  };
  const recorded = (target: object, path: string): object =>
    new Proxy(target, {
      get(object, key) {
        const value = Reflect.get(object, key) as unknown;
        const name = `${path}${String(key)}`;
        if (typeof value === "object" && value !== null) return recorded(value, `${name}.`);
        prisma.uses.push(name);
        return value;
      },
    });
  return { prisma: recorded(client, "") };
});
vi.mock("@/lib/attend/course-attempt", () => ({ recordCourseAttempt: mocks.recordCourseAttempt }));
vi.mock("@/lib/pdf/certificate", () => ({ renderCertificatePdf: mocks.renderCertificatePdf }));
vi.mock("@/lib/storage", () => ({
  uploadToStorage: mocks.uploadToStorage,
  createSignedUrl: mocks.createSignedUrl,
}));
vi.mock("@/lib/email/send", () => ({ sendEmail: mocks.sendEmail }));
vi.mock("@/lib/attend/cert-waitlist-live", () => ({ recordBlockedVisitNow: mocks.recordBlockedVisitNow }));
vi.mock("@/lib/attend/lockout-notify", () => ({ notifyAttendeeLockedOut: mocks.notifyAttendeeLockedOut }));
vi.mock("@/lib/notifications/balance-alerts-live", () => ({
  queueBalanceCrossingAlert: mocks.queueBalanceCrossingAlert,
}));

import { signApiToken } from "@/lib/api/access-token";
import { signInWithClientCredentials, withApiCaller, type ApiCaller } from "@/lib/api/authenticate";
import { certificateResponse } from "@/lib/api/certificates";
import { courseResponse } from "@/lib/api/courses";
import { quizVersion } from "@/lib/api/quiz";
import { SAMPLE_CERTIFICATE_ID } from "@/lib/api/sample";
import { submitCertificate } from "@/lib/api/submit";
import { __resetRateLimit } from "@/lib/rate-limit";

const NOW = new Date("2027-01-15T18:22:10Z");
const RIGHT = ["true", "false", "a", "b", "d"];
const TWO_RIGHT = ["true", "false", "b", "c", "a"];
const SAMPLE_PDF = "https://ace.test/samples/api-sample-certificate.pdf";

function body({ answers = RIGHT, ...change }: { answers?: string[]; [key: string]: unknown } = {}) {
  return {
    attempt_id: "aroms-1",
    course_id: "ACE-2026-00062",
    quiz_version: quizVersion(QUIZ),
    student: { name: "Jane Doe", email: "jane@example.com", license_states: ["TX"] },
    completed_on: "2027-01-10",
    attendance_confirmed: true,
    answers: answers.map((answer, i) => ({ question_id: `q${i + 1}`, answer })),
    ...change,
  };
}

type Handler = Parameters<typeof withApiCaller>[1];

async function call(handler: Handler) {
  const request = new Request("https://ace.test/api/v1", {
    headers: { authorization: `Bearer ${signApiToken("cred-1")}` },
  });
  const res = await withApiCaller(request, handler);
  return { status: res.status, body: await res.json() };
}
const submit = (change?: Parameters<typeof body>[0]) =>
  call((caller: ApiCaller) => submitCertificate(caller, body(change)));
const getCourse = () => call((caller) => courseResponse(caller, "ACE-2026-00062"));
const getCertificate = (id: string) => call((caller) => certificateResponse(caller, id));

/** A TEST call may read the credential and the course, and do nothing else. */
function expectNoSideEffects() {
  expect([...new Set(prisma.uses)].sort()).toEqual([
    "accreditedCourse.findFirst",
    "apiCredential.findUnique",
  ]);
  for (const [name, mock] of Object.entries(mocks)) expect(mock, name).not.toHaveBeenCalled();
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://ace.test/");
  resetDb();
  prisma.uses.length = 0;
  prisma.credential = { id: "cred-1", companyId: "company-1", mode: "TEST", revokedAt: null };
});
afterEach(() => {
  vi.resetAllMocks();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  __resetRateLimit();
});

describe("test mode", () => {
  it("grades real answers and returns the sample id, the sample PDF and test: true", async () => {
    const res = await submit();
    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      result: "passed",
      already_issued: false,
      certificate: {
        id: SAMPLE_CERTIFICATE_ID,
        course_id: "ACE-2026-00062",
        course_title: "Antibiotic Guide",
        provider: "AROMS",
        ce_hours: 1,
        student_name: "Jane Doe",
        completed_on: "2027-01-10",
        issued_at: NOW.toISOString(),
        pdf_url: SAMPLE_PDF,
        pdf_url_expires_at: "2027-01-15T18:37:10.000Z",
      },
      test: true,
    });
    expectNoSideEffects();
    expect(db.certs).toHaveLength(0);
  });

  it("a failing submission returns attempts_left 2 and test: true", async () => {
    // However often it is sent.
    for (const attempt_id of ["aroms-1", "aroms-2", "aroms-3", "aroms-4"]) {
      const res = await submit({ attempt_id, answers: TWO_RIGHT });
      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        result: "failed",
        score: 2,
        attempts_left: 2,
        questions: [true, true, false, false, false].map((correct, i) => ({ id: `q${i + 1}`, correct })),
        test: true,
      });
    }
    expectNoSideEffects();
  });

  it("never looks up or returns a real certificate, attempt or lockout", async () => {
    db.certs = [
      certRow({ apiAttemptId: "aroms-1" }),
      ...[1, 2, 3].map(() => certRow({ passed: false, score: 2 })),
    ];
    const before = structuredClone(db.certs);
    const passed = await submit();
    expect(passed.body).toMatchObject({ already_issued: false, certificate: { id: SAMPLE_CERTIFICATE_ID } });
    expect((await submit({ answers: TWO_RIGHT })).body).toMatchObject({ result: "failed", attempts_left: 2 });
    expectNoSideEffects();
    expect(db.certs).toEqual(before);
  });

  it("works at a zero balance, for a pass, a fail and the course call", async () => {
    db.companies = [companyRow({ certBalance: 0 })];
    expect((await submit()).status).toBe(201);
    expect((await submit({ answers: TWO_RIGHT })).body.result).toBe("failed");
    expect((await getCourse()).body).toMatchObject({ accepting_submissions: true, test: true });
    expectNoSideEffects();
    expect(db.certs).toHaveLength(0);
  });

  it("still returns invalid_request, not_found, quiz_changed, course_not_ready and course_closed", async () => {
    const expectError = async (change: Parameters<typeof body>[0], status: number, code: string) => {
      expect(await submit(change)).toMatchObject({ status, body: { error: { code }, test: true } });
    };
    await expectError({ completed_on: "soon" }, 422, "invalid_request");
    await expectError({ answers: ["true"] }, 422, "invalid_request");
    await expectError({ course_id: "ACE-0" }, 404, "not_found");
    await expectError({ quiz_version: "stale" }, 409, "quiz_changed");
    db.courses = [courseRow({ quizQuestions: [] })];
    await expectError({}, 409, "course_not_ready");
    db.courses = [courseRow({ expiresAt: new Date("2020-01-01") })];
    await expectError({}, 409, "course_closed");
    expectNoSideEffects();
  });

  it("GET the sample id works for a TEST caller and is 404 for a LIVE caller", async () => {
    const res = await getCertificate(SAMPLE_CERTIFICATE_ID);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: SAMPLE_CERTIFICATE_ID, pdf_url: SAMPLE_PDF, test: true });
    expect(prisma.uses).toEqual(["apiCredential.findUnique"]);

    prisma.credential = { ...prisma.credential, mode: "LIVE" };
    const live = await getCertificate(SAMPLE_CERTIFICATE_ID);
    expect(live).toMatchObject({ status: 404, body: { error: { code: "not_found" } } });
    expect(live.body).not.toHaveProperty("test");
  });

  it("a TEST caller gets 404 for a real certificate id, without a lookup", async () => {
    db.certs = [certRow()];
    const res = await getCertificate(db.certs[0]!.id as string);
    expect(res).toMatchObject({ status: 404, body: { error: { code: "not_found" }, test: true } });
    expect(prisma.uses).toEqual(["apiCredential.findUnique"]);
  });

  it("marks the sign-in of a TEST credential, and no LIVE response", async () => {
    const signIn = async (mode: string) => {
      const secretHash = createHash("sha256").update("s3cret").digest("hex");
      prisma.credential = { id: "cred-1", secretHash, mode, revokedAt: null };
      const res = await signInWithClientCredentials(
        new Request("https://ace.test/api/v1/auth/token", {
          method: "POST",
          body: JSON.stringify({ grant_type: "client_credentials", client_id: "dace_1", client_secret: "s3cret" }),
        }),
      );
      expect(res.status).toBe(200);
      return res.json();
    };
    expect(await signIn("TEST")).toMatchObject({ access_token: expect.any(String), test: true });
    expect(await signIn("LIVE")).not.toHaveProperty("test");

    prisma.credential = { id: "cred-1", companyId: "company-1", mode: "LIVE", revokedAt: null };
    expect((await getCourse()).body).not.toHaveProperty("test");
    expect((await submit({ completed_on: "soon" })).body).not.toHaveProperty("test");
  });
});
