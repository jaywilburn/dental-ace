import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

beforeAll(() => {
  process.env.SESSION_SECRET = "test-secret-test-secret-test-secret-1234";
});

const { findFirst, after, recordBlockedVisitNow } = vi.hoisted(() => ({
  findFirst: vi.fn(),
  after: vi.fn(),
  recordBlockedVisitNow: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({ prisma: { accreditedCourse: { findFirst } } }));
vi.mock("@/lib/attend/cert-waitlist-live", () => ({ recordBlockedVisitNow }));
vi.mock("next/server", async (original) => ({ ...(await original<object>()), after }));

import { Prisma } from "@prisma/client";
import type { ApiCaller } from "@/lib/api/authenticate";
import { courseResponse, loadApiCourse } from "@/lib/api/courses";
import { quizVersion } from "@/lib/api/quiz";
import type { QuizQuestion } from "@/lib/forms/application/schemas";

const quiz: QuizQuestion[] = [
  { type: "TF", question: "Gloves are required.", correctAnswer: "True" },
  { type: "TF", question: "Masks are optional.", correctAnswer: "False" },
  { type: "MC", question: "Pick the first one.", options: ["one", "two", "three", "four"], correctIndex: 0 },
  { type: "MC", question: "Pick the second one.", options: ["one", "two", "three", "four"], correctIndex: 1 },
  { type: "MC", question: "Pick the fourth one.", options: ["one", "two", "three", "four"], correctIndex: 3 },
];

const live: ApiCaller = { credentialId: "cred-1", companyId: "company-1", mode: "LIVE" };
const test: ApiCaller = { ...live, mode: "TEST" };
const ID = "ACE-2026-00062";

function course(change: object = {}) {
  return {
    id: "course-1",
    companyId: "company-1",
    courseIdNumber: ID,
    attendeeLinkToken: "link-token",
    expiresAt: new Date(Date.now() + 86_400_000),
    retiredAt: null as Date | null,
    eventId: null as string | null,
    quizQuestions: quiz as unknown,
    company: { name: "AROMS", certBalance: 1 },
    application: {
      courseTitle: "Antibiotic Guide" as string | null,
      ceHours: new Prisma.Decimal("1.00"),
      courseType: null,
      deliveryMethod: null,
    },
    ...change,
  };
}

/** Rows the fake database holds. It answers a query by matching its where clause. */
let rows: ReturnType<typeof course>[];

beforeEach(() => {
  rows = [course()];
  findFirst.mockImplementation(async ({ where }: { where: Record<string, unknown> }) =>
    rows.find((row) => Object.entries(where).every(([k, v]) => row[k as keyof typeof row] === v)) ?? null,
  );
});

afterEach(() => vi.resetAllMocks());

/** after() is a mock, so run whatever was queued. */
async function runQueued() {
  for (const [task] of after.mock.calls) await task();
}

async function expectError(res: Response, status: number, code: string) {
  expect(res.status).toBe(status);
  expect((await res.json()).error.code).toBe(code);
}

describe("courseResponse", () => {
  it("returns the course and its quiz without the answers", async () => {
    const res = await courseResponse(live, ID);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const text = await res.text();
    expect(text).not.toMatch(/correct/i);
    const body = JSON.parse(text);
    expect(body).toMatchObject({
      course_id: ID,
      title: "Antibiotic Guide",
      ce_hours: 1,
      accepting_submissions: true,
      attempts_allowed: 3,
      quiz_version: quizVersion(quiz),
    });
    expect(body.questions).toHaveLength(5);
    expect(body.questions[0]).toEqual({ id: "q1", type: "true_false", text: "Gloves are required." });
    expect(after).not.toHaveBeenCalled();
  });

  it("404 for another company's course, a retired course, an event session and an id with a control character", async () => {
    for (const hidden of [{ companyId: "company-2" }, { retiredAt: new Date() }, { eventId: "event-1" }]) {
      rows = [course(hidden)];
      await expectError(await courseResponse(live, ID), 404, "not_found");
    }
    findFirst.mockClear();
    for (const id of [`${ID}\u0000`, "ACE\n1", "x".repeat(101)]) {
      await expectError(await courseResponse(live, id), 404, "not_found");
      expect(await loadApiCourse("company-1", id)).toBeNull();
    }
    expect(findFirst).not.toHaveBeenCalled();
  });

  it("409 course_closed when expired; 409 course_not_ready without a valid quiz", async () => {
    rows = [course({ expiresAt: new Date(Date.now() - 1000), quizQuestions: [] })];
    await expectError(await courseResponse(live, ID), 409, "course_closed");
    for (const quizQuestions of [[], quiz.slice(0, 4), null]) {
      rows = [course({ quizQuestions })];
      await expectError(await courseResponse(live, ID), 409, "course_not_ready");
    }
  });

  it("accepting_submissions is false at a zero balance, and the blocked alert is queued with viaApi: true", async () => {
    rows = [course({ company: { name: "AROMS", certBalance: 0 } })];
    const body = await (await courseResponse(live, ID)).json();
    expect(body.accepting_submissions).toBe(false);
    expect(body.questions).toHaveLength(5);
    // Queued for after the response, not sent while the caller waits.
    expect(recordBlockedVisitNow).not.toHaveBeenCalled();
    await runQueued();
    expect(recordBlockedVisitNow).toHaveBeenCalledExactlyOnceWith({
      companyId: "company-1",
      kind: "course",
      title: "Antibiotic Guide",
      idNumber: ID,
      viaApi: true,
    });
  });

  it("a TEST caller at a zero balance gets accepting_submissions true and queues no alert", async () => {
    rows = [course({ company: { name: "AROMS", certBalance: 0 } })];
    const body = await (await courseResponse(test, ID)).json();
    expect(body.accepting_submissions).toBe(true);
    expect(after).not.toHaveBeenCalled();
  });
});
