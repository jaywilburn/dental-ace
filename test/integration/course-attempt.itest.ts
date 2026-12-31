import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { ApiCaller } from "@/lib/api/authenticate";
import type { CourseAttemptInput } from "@/lib/attend/course-attempt";
import type { AttendeeAnswer } from "@/lib/attend/scoring";
import { QUIZ } from "@/test/fakes/api-db";

/*
  What only a real Postgres can prove about issuing certificates: the company
  row lock, the unique retry key, the email match and the credential revoke
  guard. Everything else is covered against fakes by `pnpm test`.

  Run against a throwaway local database that has the schema loaded:
  TEST_DATABASE_URL=postgresql://... pnpm test:integration
  Each test creates its own company and course, and nothing is cleaned up.
*/

const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl) throw new Error("Set TEST_DATABASE_URL to a throwaway local database.");
// The host the driver will really use: a ?host= in the URL overrides the one
// before the path, so reading the URL alone is not enough.
const { host } = new Client({ connectionString: databaseUrl });
if (host !== "localhost" && host !== "127.0.0.1") {
  throw new Error(`TEST_DATABASE_URL must be on localhost or 127.0.0.1, not ${host}.`);
}
process.env.DATABASE_URL = databaseUrl;
process.env.SESSION_SECRET = "test-secret-test-secret-test-secret-1234";

const mocks = vi.hoisted(() => ({
  requireStaff: vi.fn(),
  queueBalanceCrossingAlert: vi.fn(),
}));
vi.mock("@/lib/email/send", () => ({ sendEmail: vi.fn() }));
vi.mock("@/lib/storage", () => ({
  uploadToStorage: vi.fn(),
  createSignedUrl: async (_kind: string, path: string) => `https://files.test/${path}`,
}));
vi.mock("@/lib/notifications/balance-alerts-live", () => ({
  queueBalanceCrossingAlert: mocks.queueBalanceCrossingAlert,
}));
vi.mock("@/lib/auth/session", () => ({ requireStaff: mocks.requireStaff }));
// Next's request-only functions, which throw outside a request.
vi.mock("next/server", async (original) => ({ ...(await original<object>()), after: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
}));

// Imported only now that DATABASE_URL points at the checked database.
const { prisma } = await import("@/lib/prisma");
const { recordCourseAttempt } = await import("@/lib/attend/course-attempt");
const { submitAttendance } = await import("@/lib/attend/actions");
const { submitCertificate } = await import("@/lib/api/submit");
const { loadApiCourse } = await import("@/lib/api/courses");
const { quizVersion } = await import("@/lib/api/quiz");
const { revokeApiCredential } = await import("@/lib/admin/api-credentials");

/** Each race runs this many times, so that one lucky order cannot pass. */
const ROUNDS = 10;
const TODAY = new Date().toISOString().slice(0, 10);

const RIGHT: AttendeeAnswer[] = [
  { type: "TF", answer: "True" },
  { type: "TF", answer: "False" },
  { type: "MC", answer: 0 },
  { type: "MC", answer: 1 },
  { type: "MC", answer: 3 },
];
const RIGHT_IDS = ["true", "false", "a", "b", "d"];
const WRONG: AttendeeAnswer[] = [
  { type: "TF", answer: "False" },
  { type: "TF", answer: "True" },
  { type: "MC", answer: 3 },
  { type: "MC", answer: 3 },
  { type: "MC", answer: 0 },
];

// Holds a row so that every racer is stopped at the same place, and watches for them.
const holder = new Client({ connectionString: databaseUrl });
const watcher = new Client({ connectionString: databaseUrl });

beforeAll(async () => {
  await holder.connect();
  await watcher.connect();
});
afterAll(async () => {
  await holder.end();
  await watcher.end();
  await prisma.$disconnect();
});

async function waitUntilBlocked(expected: number) {
  // Well inside Prisma's 5 second limit on a transaction.
  const deadline = Date.now() + 3_000;
  let blocked = 0;
  while (Date.now() < deadline) {
    const { rows } = await watcher.query<{ n: number }>(
      `select count(*)::int as n from pg_stat_activity
       where datname = current_database() and wait_event_type = 'Lock'`,
    );
    blocked = rows[0]!.n;
    if (blocked === expected) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error(`The race did not overlap: ${blocked} of ${expected} were waiting on a lock.`);
}

/**
 * Runs the racers at once. A row they all need is held until every one of them
 * is waiting on its own connection, then released, so they always overlap.
 * With `inOrder`, they also join the queue in the order given.
 */
async function race<T>(
  held: { table: "companies" | "api_credentials"; id: string },
  racers: (() => Promise<T>)[],
  { inOrder = false } = {},
): Promise<T[]> {
  const running: Promise<T>[] = [];
  await holder.query("begin");
  try {
    await holder.query(`select 1 from ${held.table} where id = $1 for update`, [held.id]);
    for (const start of racers) {
      running.push(start());
      if (inOrder) await waitUntilBlocked(running.length);
    }
    await waitUntilBlocked(racers.length);
  } finally {
    await holder.query("rollback");
    await Promise.allSettled(running);
  }
  return Promise.all(running);
}

/** A new company with one open course and a live API credential. */
async function createProvider(certBalance = 10) {
  const tag = randomUUID();
  const admin = await prisma.user.create({ data: { email: `admin-${tag}@x.test`, staffRole: "ADMIN" } });
  const company = await prisma.company.create({
    data: { name: `Provider ${tag}`, certBalance, certAlertThreshold: 0 },
  });
  const application = await prisma.courseApplication.create({
    data: {
      companyId: company.id,
      status: "APPROVED",
      courseTitle: "Antibiotic Guide",
      ceHours: 1,
      courseType: "Pharmacology",
      deliveryMethod: "On Demand Recording",
      applicationData: {},
    },
  });
  const { courseIdNumber } = await prisma.accreditedCourse.create({
    data: {
      applicationId: application.id,
      companyId: company.id,
      courseIdNumber: `ACE-${tag}`,
      approvedAt: new Date(),
      expiresAt: new Date(Date.now() + 365 * 86_400_000),
      quizQuestions: QUIZ,
    },
  });
  const credential = await prisma.apiCredential.create({
    data: {
      companyId: company.id,
      clientId: `client-${tag}`,
      secretHash: "unused",
      secretLast4: "0000",
      label: "Website",
      mode: "LIVE",
      createdById: admin.id,
    },
  });
  const course = (await loadApiCourse(company.id, courseIdNumber))!;
  const caller: ApiCaller = { credentialId: credential.id, companyId: company.id, mode: "LIVE" };
  const companyRow = { table: "companies" as const, id: company.id };

  /** recordCourseAttempt as the API calls it, or as the page does when attemptId is null. */
  const attempt = (
    attemptId: string | null,
    { email = "jane@x.test", answers = RIGHT }: { email?: string; answers?: AttendeeAnswer[] } = {},
  ) => {
    const input: CourseAttemptInput = {
      course,
      attendee: { name: "Jane Doe", email, licenseNumber: null, licenseType: null, licenseStates: ["TX"] },
      questions: QUIZ,
      answers,
      courseFormat: "On Demand Recording",
      completedAt: new Date(`${TODAY}T12:00:00Z`),
      api: attemptId === null ? undefined : { credentialId: credential.id, attemptId },
    };
    return recordCourseAttempt(input);
  };

  const submitThroughApi = async (attemptId: string) => {
    const response = await submitCertificate(caller, {
      attempt_id: attemptId,
      course_id: courseIdNumber,
      quiz_version: quizVersion(QUIZ),
      student: { name: "Jane Doe", email: "jane@x.test", license_states: ["TX"] },
      completed_on: TODAY,
      attendance_confirmed: true,
      answers: RIGHT_IDS.map((answer, i) => ({ question_id: `q${i + 1}`, answer })),
    });
    return { status: response.status, body: await response.json() };
  };

  const submitThroughPage = () =>
    submitAttendance({
      token: course.attendeeLinkToken,
      attendeeName: "Jane Doe",
      attendeeEmail: "jane@x.test",
      licenseStates: ["TX"],
      completionDate: TODAY,
      affirmed: true,
      answers: RIGHT,
    });

  const certificates = () =>
    prisma.issuedCertificate.findMany({ where: { companyId: company.id }, orderBy: { issuedAt: "asc" } });

  /** The balance and both issued counters, which must always move together. */
  const counts = async () => {
    const c = await prisma.company.findUniqueOrThrow({ where: { id: company.id } });
    const { certsIssuedCount } = await prisma.accreditedCourse.findUniqueOrThrow({ where: { id: course.id } });
    return { balance: c.certBalance, companyIssued: c.totalCertsIssued, courseIssued: certsIssuedCount };
  };

  return {
    company, credential, companyRow,
    attempt, submitThroughApi, submitThroughPage, certificates, counts,
  };
}

const statuses = (outcomes: { status: unknown }[]) => outcomes.map((o) => o.status).sort();

it("two identical submissions at once: one certificate, balance down by 1, one passed and one repeat", async () => {
  for (let round = 0; round < ROUNDS; round++) {
    const p = await createProvider();
    const outcomes = await race(p.companyRow, [() => p.attempt("a-1"), () => p.attempt("a-1")]);

    expect(statuses(outcomes)).toEqual(["passed", "repeat"]);
    expect(await p.certificates()).toHaveLength(1);
    expect(await p.counts()).toEqual({ balance: 9, companyIssued: 1, courseIssued: 1 });
  }
});

it("two attempt ids at once for one student: one passed and one already_certified, balance down by 1", async () => {
  for (let round = 0; round < ROUNDS; round++) {
    const p = await createProvider();
    const outcomes = await race(p.companyRow, [() => p.attempt("a-1"), () => p.attempt("a-2")]);

    expect(statuses(outcomes)).toEqual(["already_certified", "passed"]);
    const certificates = await p.certificates();
    expect(certificates).toHaveLength(1);
    // Both callers were given the same certificate.
    for (const outcome of outcomes) expect(outcome).toMatchObject({ certificateId: certificates[0]!.id });
    expect(await p.counts()).toEqual({ balance: 9, companyIssued: 1, courseIssued: 1 });
  }
});

it("four wrong submissions at once: exactly 3 failed rows, one locked_out", async () => {
  for (let round = 0; round < ROUNDS; round++) {
    const p = await createProvider();
    const outcomes = await race(
      p.companyRow,
      ["a-1", "a-2", "a-3", "a-4"].map((id) => () => p.attempt(id, { answers: WRONG })),
    );

    expect(statuses(outcomes)).toEqual(["failed", "failed", "failed", "locked_out"]);
    expect(outcomes.flatMap((o) => (o.status === "failed" ? [o.retakesLeft] : [])).sort()).toEqual([0, 1, 2]);
    expect((await p.certificates()).map((c) => c.passed)).toEqual([false, false, false]);
  }
});

it("balance 1 with two students at once: one passed, one balance_exhausted, balance is 0", async () => {
  for (let round = 0; round < ROUNDS; round++) {
    const p = await createProvider(1);
    const outcomes = await race(p.companyRow, [
      () => p.attempt("a-1", { email: "jane@x.test" }),
      () => p.attempt("a-2", { email: "john@x.test" }),
    ]);

    expect(statuses(outcomes)).toEqual(["balance_exhausted", "passed"]);
    expect(await p.certificates()).toHaveLength(1);
    expect(await p.counts()).toEqual({ balance: 0, companyIssued: 1, courseIssued: 1 });
  }
});

it("a page submit and an API submit at once share one certificate", async () => {
  for (let round = 0; round < ROUNDS; round++) {
    const p = await createProvider();
    let page: Awaited<ReturnType<typeof p.submitThroughPage>> | undefined;
    let api: Awaited<ReturnType<typeof p.submitThroughApi>> | undefined;
    const racers = [
      async () => void (page = await p.submitThroughPage()),
      async () => void (api = await p.submitThroughApi("a-1")),
    ];
    const pageFirst = round % 2 === 0;
    await race(p.companyRow, pageFirst ? racers : racers.reverse(), { inOrder: true });

    const certificates = await p.certificates();
    expect(certificates).toHaveLength(1);
    const { id } = certificates[0]!;
    expect(page).toEqual(pageFirst ? { status: "passed", certificateId: id } : { status: "already_certified" });
    expect(api).toMatchObject({
      status: pageFirst ? 200 : 201,
      body: { result: "passed", already_issued: pageFirst, certificate: { id } },
    });
    expect(await p.counts()).toEqual({ balance: 9, companyIssued: 1, courseIssued: 1 });
  }
});

it("a crash after commit: sending the same attempt_id again returns repeat", async () => {
  const p = await createProvider(1);
  // The first thing that runs after the commit, because this empties the balance.
  mocks.queueBalanceCrossingAlert.mockImplementationOnce(() => {
    throw new Error("crashed after commit");
  });
  await expect(p.attempt("a-1")).rejects.toThrow("crashed after commit");
  const [saved] = await p.certificates();
  expect(saved).toMatchObject({ passed: true, apiAttemptId: "a-1", certPdfUrl: null });

  expect(await p.attempt("a-1")).toEqual({ status: "repeat" });
  // What the provider sees: the same certificate, now with its PDF.
  expect(await p.submitThroughApi("a-1")).toMatchObject({
    status: 200,
    body: {
      result: "passed",
      already_issued: true,
      certificate: { id: saved!.id, pdf_url: `https://files.test/${saved!.id}.pdf` },
    },
  });
  expect(await p.certificates()).toHaveLength(1);
  expect(await p.counts()).toEqual({ balance: 0, companyIssued: 1, courseIssued: 1 });
});

it("an email with an underscore finds its own rows in any letter case, and never a lookalike's", async () => {
  const p = await createProvider();
  const lookalike = await p.attempt("a-1", { email: "aXb@x.test" });
  const own = await p.attempt("a-2", { email: "a_b@x.test" });
  expect([lookalike.status, own.status]).toEqual(["passed", "passed"]);

  // Legacy imports kept the address as typed, so the stored case varies too.
  const { id } = await prisma.issuedCertificate.update({
    where: { companyId_apiAttemptId: { companyId: p.company.id, apiAttemptId: "a-2" } },
    data: { attendeeEmail: "A_b@X.test" },
  });
  for (const email of ["a_b@x.test", "A_B@x.TEST"]) {
    expect(await p.attempt(null, { email })).toEqual({ status: "already_certified", certificateId: id });
  }
  expect(await p.certificates()).toHaveLength(2);
});

it("two admins revoking one credential at once leave one stamp and one audit row", async () => {
  for (let round = 0; round < ROUNDS; round++) {
    const { company, credential } = await createProvider();
    const revokeAs = (name: string) => async () => {
      const admin = await prisma.user.create({ data: { email: `${name}-${randomUUID()}@x.test` } });
      mocks.requireStaff.mockResolvedValueOnce({ id: admin.id });
      const form = new FormData();
      form.set("companyId", company.id);
      form.set("credentialId", credential.id);
      return revokeApiCredential(form).catch((err: Error) => err.message);
    };
    const results = await race({ table: "api_credentials", id: credential.id }, [revokeAs("ann"), revokeAs("bob")]);

    const revoked = `NEXT_REDIRECT:/admin/companies/${company.id}?ok=api-revoked`;
    expect(results).toEqual([revoked, revoked]);
    const audits = await prisma.adminAuditLog.findMany({
      where: { action: "API_CREDENTIAL_REVOKED", details: { path: ["credentialId"], equals: credential.id } },
    });
    expect(audits).toHaveLength(1);
    const after = await prisma.apiCredential.findUniqueOrThrow({ where: { id: credential.id } });
    expect(after.revokedAt).not.toBeNull();
    // The stamp is the audited admin's: the other one did not overwrite it.
    expect(after.revokedById).toBe(audits[0]!.actorUserId);
  }
});

it("a failed attempt does not change the balance", async () => {
  const p = await createProvider();
  expect(await p.attempt("a-1", { answers: WRONG })).toMatchObject({ status: "failed", retakesLeft: 2 });
  expect((await p.certificates()).map((c) => c.passed)).toEqual([false]);
  expect(await p.counts()).toEqual({ balance: 10, companyIssued: 0, courseIssued: 0 });
});
