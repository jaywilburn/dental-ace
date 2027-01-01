import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "@react-email/components";
import { CERT_ID, certRow, companyRow, courseRow, db, fakePrisma, QUIZ, resetDb } from "@/test/fakes/api-db";

/*
  Runs the real grading, issuing and delivery code against an in-memory database,
  so these tests see the rows and balance a submission leaves. Only the edges are
  mocked: PDF rendering, storage, email and alerts.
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
}));
vi.mock("next/server", async (original) => ({ ...(await original<object>()), after: mocks.after }));
vi.mock("@/lib/prisma", async () => ({ prisma: (await import("@/test/fakes/api-db")).fakePrisma }));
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

import type { ApiCaller } from "@/lib/api/authenticate";
import { quizVersion } from "@/lib/api/quiz";
import { submitCertificate } from "@/lib/api/submit";

const caller: ApiCaller = { credentialId: "cred-1", companyId: "company-1", mode: "LIVE" };
const TODAY = new Date().toISOString().slice(0, 10);
const RIGHT = ["true", "false", "a", "b", "d"];
const TWO_RIGHT = ["true", "false", "b", "c", "a"];

function body(change: { answers?: string[]; email?: string; [key: string]: unknown } = {}) {
  const { answers = RIGHT, email = "Jane@Example.com", ...rest } = change;
  return {
    attempt_id: "aroms-1",
    course_id: "ACE-2026-00062",
    quiz_version: quizVersion(QUIZ),
    student: { name: "Jane Doe", email, license_states: ["TX"] },
    completed_on: TODAY,
    attendance_confirmed: true,
    answers: answers.map((answer, i) => ({ question_id: `q${i + 1}`, answer })),
    ...rest,
  };
}

async function submit(change?: Parameters<typeof body>[0]) {
  const res = await submitCertificate(caller, body(change));
  const text = await res.text();
  return { status: res.status, text, body: JSON.parse(text) };
}
const failWith = (attempt_id: string) => submit({ attempt_id, answers: TWO_RIGHT });
const balance = () => db.companies[0]!.certBalance;

/** after() is a mock, so run whatever was queued. */
async function runQueued() {
  for (const [task] of mocks.after.mock.calls) await task();
  mocks.after.mockClear();
}

const QUIZ_EDITED = QUIZ.map((q, i) => (i === 0 ? { ...q, question: "Gloves are always required." } : q));

beforeEach(() => {
  resetDb();
  mocks.renderCertificatePdf.mockResolvedValue(Buffer.from("PDF-BYTES"));
  mocks.createSignedUrl.mockImplementation(async (_kind: string, path: string) => `https://files.test/${path}`);
});
afterEach(() => {
  vi.resetAllMocks();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("submitCertificate", () => {
  it("passed: 201 with the certificate, one row, email queued with viaApi: true", async () => {
    const res = await submit();
    const row = db.certs[0]!;
    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      result: "passed",
      already_issued: false,
      certificate: {
        id: row.id,
        course_id: "ACE-2026-00062",
        course_title: "Antibiotic Guide",
        provider: "AROMS",
        ce_hours: 1,
        student_name: "Jane Doe",
        completed_on: TODAY,
        issued_at: (row.issuedAt as Date).toISOString(),
        pdf_url: `https://files.test/${row.id}.pdf`,
        pdf_url_expires_at: expect.any(String),
      },
    });
    expect(db.certs).toHaveLength(1);
    expect(row).toMatchObject({
      passed: true,
      score: 5,
      attendeeEmail: "jane@example.com",
      apiCredentialId: "cred-1",
      apiAttemptId: "aroms-1",
      certPdfUrl: `${row.id}.pdf`,
    });
    expect(balance()).toBe(9);

    // Sent after the response, to the address as entered, without our quiz page.
    expect(mocks.sendEmail).not.toHaveBeenCalled();
    await runQueued();
    expect(mocks.sendEmail).toHaveBeenCalledTimes(1);
    const email = mocks.sendEmail.mock.calls[0]![0];
    expect(email.to).toBe("Jane@Example.com");
    expect(email.attachments).toHaveLength(1);
    expect(await render(email.react)).not.toContain("/attend/");
  });

  it("failed: 200 with score, attempts_left and per-question results, and no correct answers anywhere", async () => {
    const res = await failWith("aroms-1");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      result: "failed",
      score: 2,
      attempts_left: 2,
      questions: [
        { id: "q1", correct: true },
        { id: "q2", correct: true },
        { id: "q3", correct: false },
        { id: "q4", correct: false },
        { id: "q5", correct: false },
      ],
    });
    expect(db.certs).toHaveLength(1);
    expect(balance()).toBe(10);
    expect(mocks.after).not.toHaveBeenCalled();

    // Not even once there is no attempt left.
    await failWith("aroms-2");
    const last = await failWith("aroms-3");
    expect(last.body.attempts_left).toBe(0);
    expect(last.text).not.toMatch(/correctAnswer|correctIndex|correct_answer/);
    expect(mocks.notifyAttendeeLockedOut).toHaveBeenCalledTimes(1);
  });

  it("same attempt_id after a pass: 200, already_issued true, no second row and no second email", async () => {
    const first = await submit();
    await runQueued();
    // The answers do not matter: the recorded outcome is what comes back.
    const again = await submit({ answers: TWO_RIGHT });
    await runQueued();
    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({ result: "passed", already_issued: true });
    expect(again.body.certificate.id).toBe(first.body.certificate.id);
    expect(db.certs).toHaveLength(1);
    expect(balance()).toBe(9);
    expect(mocks.sendEmail).toHaveBeenCalledTimes(1);
  });

  it("same attempt_id after a failure: same score, no new row", async () => {
    await failWith("aroms-1");
    // No per-question marks, even though the quiz has not changed.
    const again = await submit({ email: "JANE@example.com" });
    expect(again.status).toBe(200);
    expect(again.body).toEqual({ result: "failed", score: 2, attempts_left: 2 });
    expect(db.certs).toHaveLength(1);

    // attempts_left is the current count, not the count at the time.
    await failWith("aroms-2");
    expect((await failWith("aroms-1")).body).toMatchObject({ score: 2, attempts_left: 1 });
    db.certs.forEach((row) => (row.attemptResetAt = new Date()));
    expect((await failWith("aroms-1")).body).toMatchObject({ score: 2, attempts_left: 3 });

    // A later pass does not rewrite what that attempt was.
    await submit({ attempt_id: "aroms-3" });
    expect((await failWith("aroms-1")).body).toMatchObject({ result: "failed", score: 2 });
    expect(db.certs).toHaveLength(3);
  });

  it("same attempt_id after a failure and a quiz edit: no questions key", async () => {
    await failWith("aroms-1");
    db.courses[0]!.quizQuestions = QUIZ_EDITED;
    // Resent with the new version: the stored answers belong to the old quiz.
    const again = await submit({ quiz_version: quizVersion(QUIZ_EDITED), answers: TWO_RIGHT });
    expect(again.body).toEqual({ result: "failed", score: 2, attempts_left: 2 });
    // The same when the quiz has become unusable.
    db.courses[0]!.quizQuestions = [];
    expect((await failWith("aroms-1")).body).toEqual({ result: "failed", score: 2, attempts_left: 2 });
  });

  it("same attempt_id for another student or course: 409 attempt_id_reused", async () => {
    await submit();
    db.courses.push(courseRow({ id: "course-2", courseIdNumber: "ACE-2026-00063" }));
    for (const change of [{ email: "john@example.com" }, { course_id: "ACE-2026-00063" }]) {
      const res = await submit(change);
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe("attempt_id_reused");
      expect(res.text).not.toContain("Jane");
    }
    expect(db.certs).toHaveLength(1);
  });

  it("another company's attempt_id and course do not exist here", async () => {
    db.companies.push(companyRow({ id: "company-2", name: "Other" }));
    db.courses.push(courseRow({ id: "course-2", companyId: "company-2", courseIdNumber: "ACE-2026-00063" }));
    db.certs = [certRow({ companyId: "company-2", courseId: "course-2", apiAttemptId: "aroms-1" })];
    expect((await submit({ course_id: "ACE-2026-00063" })).body.error.code).toBe("not_found");
    expect((await submit()).status).toBe(201);
  });

  it("new attempt_id after a pass: the original certificate, even when the course expired or the balance is 0", async () => {
    db.certs = [
      certRow({ id: "33333333-3333-4333-8333-333333333333", supersededAt: new Date(), issuedAt: new Date("2020-01-01") }),
      certRow({ attendeeEmail: "JANE@example.com" }),
    ];
    db.companies = [companyRow({ certBalance: 0 })];
    for (const expiresAt of [new Date("2099-01-01"), new Date("2020-01-01")]) {
      db.courses = [courseRow({ expiresAt })];
      const res = await submit({ attempt_id: "aroms-9" });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ already_issued: true, certificate: { id: CERT_ID } });
    }
    expect(db.certs).toHaveLength(2);
    expect(mocks.after).not.toHaveBeenCalled();
  });

  it("returns the earliest certificate when a student somehow has two", async () => {
    const later = certRow({ id: "33333333-3333-4333-8333-333333333333", issuedAt: new Date("2026-12-20") });
    db.certs = [later, certRow()];
    expect((await submit()).body.certificate.id).toBe(CERT_ID);
  });

  it("renders the missing PDF of an existing certificate", async () => {
    db.certs = [certRow({ certPdfUrl: null })];
    expect((await submit()).body.certificate.pdf_url).toBe(`https://files.test/${CERT_ID}.pdf`);
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });

  it("404 when the student's only certificate is a superseded copy", async () => {
    db.certs = [certRow({ supersededAt: new Date() })];
    expect((await submit()).status).toBe(404);
    expect(db.certs).toHaveLength(1);
  });

  it("never returns the certificate of a student whose email only looks alike", async () => {
    // Postgres reads the _ in jane_doe as "any character".
    db.certs = [certRow({ attendeeName: "Janex", attendeeEmail: "janexdoe@example.com" })];
    expect((await submit({ email: "jane_doe@example.com" })).text).not.toContain("Janex");
  });

  it("stale quiz_version: 409 quiz_changed, nothing recorded", async () => {
    const sent = body();
    db.courses[0]!.quizQuestions = QUIZ_EDITED;
    const res = await submitCertificate(caller, sent);
    expect(res.status).toBe(409);
    expect((await res.json()).error.code).toBe("quiz_changed");
    expect(db.certs).toHaveLength(0);
  });

  it("422 for a bad body, a bad answer; 404, course_closed and course_not_ready for the course", async () => {
    const bad = await submitCertificate(caller, null);
    expect(bad.status).toBe(422);
    const answers = await submit({ answers: ["true", "false", "a", "b", "z"] });
    expect(answers.status).toBe(422);
    expect(Object.keys(answers.body.error.fields)).toEqual(["answers.q5"]);

    expect((await submit({ course_id: "ACE-0" })).status).toBe(404);
    db.courses = [courseRow({ retiredAt: new Date() })];
    expect((await submit()).status).toBe(404);
    db.courses = [courseRow({ expiresAt: new Date("2020-01-01"), quizQuestions: [] })];
    expect((await submit()).body.error.code).toBe("course_closed");
    db.courses = [courseRow({ quizQuestions: [] })];
    expect((await submit()).body.error.code).toBe("course_not_ready");
    expect(db.certs).toHaveLength(0);
  });

  it("third failure already used: 409 attempts_exhausted", async () => {
    for (const id of ["aroms-1", "aroms-2", "aroms-3"]) await failWith(id);
    const res = await submit({ attempt_id: "aroms-4" });
    expect(res.status).toBe(409);
    expect(res.body.error).toMatchObject({
      code: "attempts_exhausted",
      message: expect.stringContaining("info@dentalace.org"),
    });
    expect(db.certs).toHaveLength(3);
  });

  it("zero balance: 409 no_certificates_available, nothing recorded, alert queued with viaApi: true", async () => {
    db.companies = [companyRow({ certBalance: 0 })];
    const res = await failWith("aroms-1");
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("no_certificates_available");
    expect(db.certs).toHaveLength(0);
    expect(mocks.recordBlockedVisitNow).not.toHaveBeenCalled();
    await runQueued();
    expect(mocks.recordBlockedVisitNow).toHaveBeenCalledExactlyOnceWith({
      companyId: "company-1",
      kind: "course",
      title: "Antibiotic Guide",
      idNumber: "ACE-2026-00062",
      viaApi: true,
    });
    // The same request works after a top-up.
    db.companies = [companyRow({ certBalance: 5 })];
    expect((await submit()).status).toBe(201);
  });

  it("a course retired just before the lock: 404, nothing recorded", async () => {
    vi.spyOn(fakePrisma, "$executeRaw").mockImplementation(async () => {
      db.courses[0]!.retiredAt = new Date();
      return 1;
    });
    expect((await submit()).status).toBe(404);
    expect(db.certs).toHaveLength(0);
  });

  it("the same request recorded just before the lock is answered as a repeat", async () => {
    const failedRow = certRow({
      passed: false,
      score: 2,
      certPdfUrl: null,
      apiAttemptId: "aroms-1",
      quizResponses: [
        { type: "TF", answer: "True" },
        { type: "TF", answer: "False" },
        { type: "MC", answer: 1 },
        { type: "MC", answer: 2 },
        { type: "MC", answer: 0 },
      ],
    });
    for (const row of [certRow({ apiAttemptId: "aroms-1" }), failedRow]) {
      db.certs = [];
      vi.spyOn(fakePrisma, "$executeRaw").mockImplementation(async () => {
        db.certs = [row];
        return 1;
      });
      const res = await submit({ answers: row.passed ? RIGHT : TWO_RIGHT });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject(
        row.passed ? { already_issued: true, certificate: { id: CERT_ID } } : { score: 2, attempts_left: 2 },
      );
      expect(db.certs).toHaveLength(1);
    }
    expect(mocks.after).not.toHaveBeenCalled();
  });

  it("a certificate issued just before the lock is answered as already issued", async () => {
    vi.spyOn(fakePrisma, "$executeRaw").mockImplementation(async () => {
      db.certs = [certRow()];
      return 1;
    });
    const res = await submit();
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ already_issued: true, certificate: { id: CERT_ID } });
    expect(mocks.after).not.toHaveBeenCalled();
  });

  it("certificate format is the course's declared format", async () => {
    db.courses[0]!.application = {
      ...(db.courses[0]!.application as object),
      deliveryMethod: "On Demand Video", // a legacy value of On Demand Recording
    };
    await submit();
    expect(db.certs[0]!.deliveryMethod).toBe("On Demand Recording");
    expect(mocks.renderCertificatePdf.mock.calls[0]![0].deliveryMethod).toBe("On Demand Recording");
  });

  it("queues the email before the render finishes, and the email waits for the PDF", async () => {
    let finishRender: (pdf: Buffer) => void = () => {};
    mocks.renderCertificatePdf.mockReturnValue(new Promise<Buffer>((resolve) => (finishRender = resolve)));
    const response = submit();
    await vi.waitFor(() => expect(mocks.renderCertificatePdf).toHaveBeenCalled());
    expect(mocks.after).toHaveBeenCalledTimes(1);

    const emailing = runQueued();
    await Promise.resolve();
    expect(mocks.sendEmail).not.toHaveBeenCalled();
    finishRender(Buffer.from("PDF-BYTES"));
    await emailing;
    expect(mocks.sendEmail.mock.calls[0]![0].attachments[0].content).toEqual(Buffer.from("PDF-BYTES"));
    expect((await response).status).toBe(201);
    expect(mocks.renderCertificatePdf).toHaveBeenCalledTimes(1);
  });

  it("PDF storage fails: 201 with pdf_url null", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.uploadToStorage.mockRejectedValue(new Error("storage down"));
    const res = await submit();
    expect(res.status).toBe(201);
    expect(res.body.certificate).toMatchObject({ pdf_url: null, pdf_url_expires_at: null });
    // Rendered once, not again for the response, and still emailed.
    expect(mocks.renderCertificatePdf).toHaveBeenCalledTimes(1);
    await runQueued();
    expect(mocks.sendEmail).toHaveBeenCalledTimes(1);
  });

  it("PDF storage never answers: 201 with pdf_url null after 10 seconds, and the email has the PDF", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.uploadToStorage.mockReturnValue(new Promise(() => {}));
    const answered = vi.fn();
    const response = submit();
    void response.then(answered);
    await vi.advanceTimersByTimeAsync(9_999);
    expect(answered).not.toHaveBeenCalled();
    const emailing = runQueued();
    await vi.advanceTimersByTimeAsync(1);

    const res = await response;
    expect(res.status).toBe(201);
    expect(res.body.certificate).toMatchObject({ pdf_url: null, pdf_url_expires_at: null });
    await emailing;
    expect(mocks.sendEmail).toHaveBeenCalledTimes(1);
    expect(mocks.sendEmail.mock.calls[0]![0].attachments[0].content).toEqual(Buffer.from("PDF-BYTES"));

    // The retry is answered too, and does not send a second email.
    const retry = submit();
    await vi.advanceTimersByTimeAsync(10_000);
    expect((await retry).body).toMatchObject({ already_issued: true, certificate: { pdf_url: null } });
    expect(mocks.sendEmail).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("the signed link never answers: 201 with pdf_url null after 10 seconds", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.createSignedUrl.mockReturnValue(new Promise(() => {}));
    const response = submit();
    await vi.advanceTimersByTimeAsync(10_000);
    const res = await response;
    expect(res.status).toBe(201);
    expect(res.body.certificate).toMatchObject({ pdf_url: null, pdf_url_expires_at: null });
    // Only the link is missing: the file was stored.
    expect(db.certs[0]!.certPdfUrl).toBe(`${db.certs[0]!.id}.pdf`);
    await runQueued();
    expect(mocks.sendEmail).toHaveBeenCalledTimes(1);
  });
});
