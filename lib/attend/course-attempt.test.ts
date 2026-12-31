import { describe, it, expect, vi, beforeEach } from "vitest";
import type { QuizQuestion } from "@/lib/forms/application/schemas";
import type { AttendeeAnswer } from "@/lib/attend/scoring";

/*
  recordCourseAttempt: the one locked path that grades, counts attempts and
  issues, shared by the attendee page and the provider API. The page's own
  results stay covered by actions.test.ts; this file covers what runs under the
  company lock and what only the API does.
*/

const { prismaMock, notifyAttendeeLockedOut, queueBalanceCrossingAlert } = vi.hoisted(() => ({
  prismaMock: { $transaction: vi.fn() },
  notifyAttendeeLockedOut: vi.fn(),
  queueBalanceCrossingAlert: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/attend/lockout-notify", () => ({ notifyAttendeeLockedOut }));
vi.mock("@/lib/notifications/balance-alerts-live", () => ({ queueBalanceCrossingAlert }));

import { recordCourseAttempt, type CourseAttemptInput } from "@/lib/attend/course-attempt";

const MC = { type: "MC" as const, question: "Pick the first.", options: ["a", "b", "c", "d"], correctIndex: 0 };
const QUESTIONS = [
  { type: "TF", question: "One.", correctAnswer: "True" },
  { type: "TF", question: "Two.", correctAnswer: "True" },
  MC,
  MC,
  MC,
] as QuizQuestion[];

const RIGHT: AttendeeAnswer[] = [
  { type: "TF", answer: "True" },
  { type: "TF", answer: "True" },
  { type: "MC", answer: 0 },
  { type: "MC", answer: 0 },
  { type: "MC", answer: 0 },
];
const WRONG: AttendeeAnswer[] = [
  { type: "TF", answer: "False" },
  { type: "TF", answer: "False" },
  { type: "MC", answer: 1 },
  { type: "MC", answer: 1 },
  { type: "MC", answer: 1 },
];

const API = { credentialId: "cred-1", attemptId: "aroms-84213-1" };

function input(overrides: Partial<CourseAttemptInput> = {}): CourseAttemptInput {
  return {
    course: {
      id: "course-1",
      companyId: "company-1",
      courseIdNumber: "ACE-1001",
      attendeeLinkToken: "link-token",
      company: { name: "Bright Smile CE" },
      application: {
        courseTitle: "Infection Control",
        ceHours: 2,
        courseType: "Infection Control",
        deliveryMethod: "Online (self-study)",
      },
    },
    attendee: {
      name: "John Doe",
      email: "John@CEExchange.io",
      licenseNumber: "TX-RDH-1",
      licenseType: "RDH",
      licenseStates: ["TX"],
    },
    questions: QUESTIONS,
    answers: RIGHT,
    courseFormat: "On Demand Recording",
    completedAt: new Date("2026-12-01T12:00:00Z"),
    ...overrides,
  };
}

type Row = { id: string; passed: boolean; supersededAt: Date | null; attemptResetAt?: Date };
const failedRow = (id: string): Row => ({ id, passed: false, supersededAt: null });

function mockTx({ prior = [], recorded = null, certBalance = 400, liveCourse = true }: {
  prior?: Row[];
  recorded?: { id: string } | null;
  certBalance?: number;
  liveCourse?: boolean;
} = {}) {
  const tx = {
    $executeRaw: vi.fn(),
    issuedCertificate: {
      findUnique: vi.fn().mockResolvedValue(recorded),
      // Only the filters that tell the rows in `prior` apart.
      findMany: vi.fn(async ({ where }: { where: Partial<Row> & Record<string, unknown> }) =>
        prior.filter(
          (row) =>
            (where.passed === undefined || row.passed === where.passed) &&
            (where.attemptResetAt === undefined || (row.attemptResetAt ?? null) === where.attemptResetAt),
        ),
      ),
      create: vi.fn().mockResolvedValue({ id: "cert-1" }),
    },
    accreditedCourse: { updateMany: vi.fn().mockResolvedValue({ count: liveCourse ? 1 : 0 }) },
    company: {
      findUniqueOrThrow: vi.fn().mockResolvedValue({ certBalance, certAlertThreshold: 25 }),
      update: vi.fn().mockResolvedValue({}),
    },
  };
  prismaMock.$transaction.mockImplementation(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx));
  return tx;
}

describe("recordCourseAttempt", () => {
  beforeEach(() => vi.clearAllMocks());

  it("records a failed attempt inside the locked transaction", async () => {
    const tx = mockTx();
    const outcome = await recordCourseAttempt(input({ answers: WRONG }));

    expect(outcome).toEqual({
      status: "failed",
      score: 0,
      correct: [false, false, false, false, false],
      retakesLeft: 2,
    });
    expect(tx.issuedCertificate.create).toHaveBeenCalledTimes(1);
    expect(tx.issuedCertificate.create.mock.calls[0][0].data).toMatchObject({
      passed: false,
      score: 0,
      attendeeEmail: "john@ceexchange.io",
    });
    const locked = tx.$executeRaw.mock.invocationCallOrder[0];
    expect(locked).toBeLessThan(tx.issuedCertificate.findMany.mock.invocationCallOrder[0]);
    expect(locked).toBeLessThan(tx.issuedCertificate.create.mock.invocationCallOrder[0]);
    // A failed attempt never touches the balance.
    expect(tx.company.update).not.toHaveBeenCalled();
  });

  it("recounts attempts under the lock", async () => {
    const tx = mockTx({ prior: [failedRow("f1"), failedRow("f2"), failedRow("f3")] });
    expect(await recordCourseAttempt(input())).toEqual({ status: "locked_out" });
    const wheres = tx.issuedCertificate.findMany.mock.calls.map(([args]) => args.where);
    const student = {
      courseId: "course-1",
      attendeeEmail: { equals: "john@ceexchange.io", mode: "insensitive" },
    };
    expect(wheres).toEqual([
      { ...student, passed: false, attemptResetAt: null },
      { ...student, passed: true },
    ]);
    expect(tx.issuedCertificate.create).not.toHaveBeenCalled();
  });

  it("a reset clears failed attempts but never a pass", async () => {
    const attemptResetAt = new Date("2026-12-08T00:00:00Z");
    mockTx({ prior: ["f1", "f2", "f3"].map((id) => ({ ...failedRow(id), attemptResetAt })) });
    expect(await recordCourseAttempt(input({ answers: WRONG }))).toMatchObject({ status: "failed", retakesLeft: 2 });

    // The reset never stamps a passed row. If one were stamped, that student
    // must still not get a second certificate.
    const tx = mockTx({ prior: [{ id: "c1", passed: true, supersededAt: null, attemptResetAt }] });
    expect(await recordCourseAttempt(input())).toEqual({ status: "already_certified", certificateId: "c1" });
    expect(tx.issuedCertificate.create).not.toHaveBeenCalled();
    expect(tx.company.update).not.toHaveBeenCalled();
  });

  it("does not count a lookalike email: the underscore in jane_doe is escaped", async () => {
    const tx = mockTx();
    await recordCourseAttempt(input({ attendee: { ...input().attendee, email: "jane_doe@x.com" } }));
    expect(tx.issuedCertificate.findMany.mock.calls[0][0].where.attendeeEmail).toEqual({
      equals: "jane\\_doe@x.com",
      mode: "insensitive",
    });
    // Escaped for matching only, never in what is stored.
    expect(tx.issuedCertificate.create.mock.calls[0][0].data.attendeeEmail).toBe("jane_doe@x.com");
  });

  it("returns the existing certificate id", async () => {
    const tx = mockTx({ prior: [{ id: "c1", passed: true, supersededAt: null }] });
    expect(await recordCourseAttempt(input())).toEqual({ status: "already_certified", certificateId: "c1" });
    expect(tx.issuedCertificate.create).not.toHaveBeenCalled();
    expect(tx.company.update).not.toHaveBeenCalled();
  });

  it("prefers the certificate that was not superseded", async () => {
    mockTx({
      prior: [
        { id: "old-copy", passed: true, supersededAt: new Date("2026-12-08T00:00:00Z") },
        failedRow("f1"),
        { id: "kept", passed: true, supersededAt: null },
      ],
    });
    expect(await recordCourseAttempt(input())).toEqual({ status: "already_certified", certificateId: "kept" });
  });

  it("still counts a superseded certificate when it is the only one", async () => {
    mockTx({ prior: [{ id: "old-copy", passed: true, supersededAt: new Date("2026-12-08T00:00:00Z") }] });
    expect(await recordCourseAttempt(input())).toEqual({ status: "already_certified", certificateId: "old-copy" });
  });

  it("api: a recorded attempt id is a repeat and writes nothing", async () => {
    const tx = mockTx({ recorded: { id: "f1" }, prior: [failedRow("f1")] });
    expect(await recordCourseAttempt(input({ api: API }))).toEqual({ status: "repeat" });
    expect(tx.issuedCertificate.findUnique.mock.calls[0][0].where).toEqual({
      companyId_apiAttemptId: { companyId: "company-1", apiAttemptId: "aroms-84213-1" },
    });
    expect(tx.$executeRaw.mock.invocationCallOrder[0]).toBeLessThan(
      tx.issuedCertificate.findUnique.mock.invocationCallOrder[0],
    );
    expect(tx.issuedCertificate.create).not.toHaveBeenCalled();
    expect(tx.company.update).not.toHaveBeenCalled();
    expect(notifyAttendeeLockedOut).not.toHaveBeenCalled();
  });

  it("api: a zero balance records nothing, even for wrong answers", async () => {
    const tx = mockTx({ certBalance: 0 });
    expect(await recordCourseAttempt(input({ api: API, answers: WRONG }))).toEqual({ status: "balance_exhausted" });
    expect(tx.issuedCertificate.create).not.toHaveBeenCalled();
  });

  it("api: a certified student is found even at a zero balance", async () => {
    mockTx({ certBalance: 0, prior: [{ id: "c1", passed: true, supersededAt: null }] });
    expect(await recordCourseAttempt(input({ api: API }))).toEqual({
      status: "already_certified",
      certificateId: "c1",
    });
  });

  it("page: at a zero balance a failure is still recorded and a pass is refused", async () => {
    const failing = mockTx({ certBalance: 0 });
    expect(await recordCourseAttempt(input({ answers: WRONG }))).toMatchObject({ status: "failed" });
    expect(failing.issuedCertificate.create).toHaveBeenCalledTimes(1);

    const passing = mockTx({ certBalance: 0 });
    expect(await recordCourseAttempt(input())).toEqual({ status: "balance_exhausted" });
    expect(passing.issuedCertificate.create).not.toHaveBeenCalled();
  });

  it("reports a course retired mid-submit and queues nothing", async () => {
    const tx = mockTx({ liveCourse: false, certBalance: 1 });
    expect(await recordCourseAttempt(input())).toEqual({ status: "course_retired" });
    expect(tx.issuedCertificate.create).not.toHaveBeenCalled();
    expect(queueBalanceCrossingAlert).not.toHaveBeenCalled();
  });

  it("api: stamps the credential and attempt id on passed and failed rows", async () => {
    for (const answers of [RIGHT, WRONG]) {
      const tx = mockTx();
      await recordCourseAttempt(input({ api: API, answers }));
      expect(tx.issuedCertificate.create.mock.calls[0][0].data).toMatchObject({
        passed: answers === RIGHT,
        apiCredentialId: "cred-1",
        apiAttemptId: "aroms-84213-1",
      });
    }
  });

  it("page: rows carry no api fields", async () => {
    for (const answers of [RIGHT, WRONG]) {
      const tx = mockTx();
      await recordCourseAttempt(input({ answers }));
      const { data } = tx.issuedCertificate.create.mock.calls[0][0];
      expect(data.apiCredentialId).toBeUndefined();
      expect(data.apiAttemptId).toBeUndefined();
      expect(tx.issuedCertificate.findUnique).not.toHaveBeenCalled();
    }
  });

  it("notifies AADB only when the third attempt fails", async () => {
    mockTx({ prior: [failedRow("f1")] });
    await recordCourseAttempt(input({ answers: WRONG }));
    expect(notifyAttendeeLockedOut).not.toHaveBeenCalled();

    mockTx({ prior: [failedRow("f1"), failedRow("f2")] });
    expect(await recordCourseAttempt(input({ answers: WRONG }))).toMatchObject({ status: "failed", retakesLeft: 0 });
    expect(notifyAttendeeLockedOut).toHaveBeenCalledTimes(1);
    expect(notifyAttendeeLockedOut).toHaveBeenCalledWith({
      kind: "course",
      title: "Infection Control",
      idNumber: "ACE-1001",
      companyName: "Bright Smile CE",
      attendeeName: "John Doe",
      attendeeEmail: "john@ceexchange.io",
    });
  });

  it("queues the balance alert only after the transaction commits", async () => {
    const tx = mockTx({ certBalance: 1 });
    prismaMock.$transaction.mockImplementation(async (fn: (t: typeof tx) => Promise<unknown>) => {
      const result = await fn(tx);
      expect(queueBalanceCrossingAlert).not.toHaveBeenCalled();
      return result;
    });
    expect(await recordCourseAttempt(input())).toEqual({ status: "passed", certificateId: "cert-1" });
    expect(queueBalanceCrossingAlert).toHaveBeenCalledWith("company-1", "exhausted");
  });
});
