import { describe, it, expect, vi, beforeEach } from "vitest";

/*
  Committee approval through the real reviewer actions: votes one and two leave
  the application PENDING, the third accredits it, a repeat vote is refused,
  admins cannot vote, a decided item redirects instead of throwing, and a
  rejection voids the round's approvals in the same transaction.
*/

const m = vi.hoisted(() => {
  const tx = {
    $executeRaw: vi.fn(),
    $queryRaw: vi.fn(),
    reviewApproval: { findMany: vi.fn(), create: vi.fn(), updateMany: vi.fn() },
    courseApplication: { updateMany: vi.fn() },
  };
  return {
    tx,
    getCurrentUser: vi.fn(),
    prisma: {
      courseApplication: { findUnique: vi.fn() },
      $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
    },
    redirect: vi.fn((url: string): never => {
      throw new Error(`NEXT_REDIRECT:${url}`);
    }),
    accreditApplicationTx: vi.fn(),
    renderCourseAssets: vi.fn(),
    recordAdminAction: vi.fn(),
    sendEmail: vi.fn(),
  };
});

vi.mock("@/lib/auth/session", () => ({ getCurrentUser: m.getCurrentUser }));
vi.mock("@/lib/prisma", () => ({ prisma: m.prisma }));
vi.mock("next/navigation", () => ({ redirect: m.redirect }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/admin/audit", () => ({ recordAdminAction: m.recordAdminAction }));
vi.mock("@/lib/email/send", () => ({ sendEmail: m.sendEmail }));
vi.mock("@/lib/app-url", () => ({ appBaseUrl: () => "https://www.dentalace.org" }));
vi.mock("@/lib/reviewer/accredit", () => ({
  accreditApplicationTx: m.accreditApplicationTx,
  renderCourseAssets: m.renderCourseAssets,
}));
vi.mock("@/lib/forms/application/schemas", () => ({
  applicationDataReadSchema: {
    safeParse: () => ({
      success: true,
      data: { courseTitle: "Airway Basics", ceCreditHours: 2, deliveryFormat: "Online" },
    }),
  },
}));
vi.mock("@/emails/application-approved", () => ({
  default: Object.assign(vi.fn(() => null), { subject: vi.fn(() => "Approved") }),
}));
vi.mock("@/emails/application-rejected", () => ({
  default: Object.assign(vi.fn(() => null), { subject: vi.fn(() => "Rejected") }),
}));

import { approveApplication, rejectApplication } from "@/lib/reviewer/actions";

const APP_ID = "11111111-1111-1111-1111-111111111111";
const reviewer = (id: string, staffRole: "REVIEWER" | "ADMIN" = "REVIEWER") => ({ id, staffRole });

function form(fields: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
}

async function redirectOf(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    const msg = (e as Error).message;
    if (msg.startsWith("NEXT_REDIRECT:")) return msg.slice("NEXT_REDIRECT:".length);
    throw e;
  }
  throw new Error("expected a redirect");
}

beforeEach(() => {
  vi.clearAllMocks();
  m.prisma.courseApplication.findUnique.mockResolvedValue({
    id: APP_ID,
    status: "PENDING",
    companyId: "co-1",
    renewalOfCourseId: null,
    applicationData: {},
    submittedAt: new Date("2026-12-01"),
    createdAt: new Date("2026-12-01"),
    company: { id: "co-1", name: "Airway Circle", users: [{ email: "owner@example.com" }] },
  });
  m.tx.$queryRaw.mockResolvedValue([{ status: "PENDING" }]);
  m.accreditApplicationTx.mockResolvedValue({
    courseId: "c-1",
    applicationId: APP_ID,
    courseIdNumber: "ACE-2026-00123",
    attendeeLinkToken: "tok",
    qrStoragePath: "q",
    pdfStoragePath: "p",
    eventScoped: false,
  });
  m.renderCourseAssets.mockResolvedValue({ qrPng: null, letterPdf: null });
});

describe("approveApplication (committee vote)", () => {
  it("records the first and second approvals without accrediting", async () => {
    m.getCurrentUser.mockResolvedValue(reviewer("r2"));
    m.tx.reviewApproval.findMany.mockResolvedValue([{ reviewerId: "r1" }]);

    const url = await redirectOf(approveApplication(form({ applicationId: APP_ID, reviewerNotes: "Fine" })));

    expect(url).toBe("/reviewer?just=voted&count=2");
    expect(m.tx.reviewApproval.create).toHaveBeenCalledWith({
      data: { courseApplicationId: APP_ID, reviewerId: "r2", notes: "Fine" },
    });
    expect(m.recordAdminAction).toHaveBeenCalledWith(
      m.tx,
      expect.objectContaining({
        actorUserId: "r2",
        action: "REVIEW_APPROVAL_RECORDED",
        details: expect.objectContaining({ approvalCount: 2, finalized: false }),
      }),
    );
    expect(m.accreditApplicationTx).not.toHaveBeenCalled();
    expect(m.sendEmail).not.toHaveBeenCalled();
  });

  it("accredits on the third approval and emails the provider", async () => {
    m.getCurrentUser.mockResolvedValue(reviewer("r3"));
    m.tx.reviewApproval.findMany.mockResolvedValue([{ reviewerId: "r1" }, { reviewerId: "r2" }]);

    const url = await redirectOf(approveApplication(form({ applicationId: APP_ID, reviewerNotes: "Good" })));

    expect(url).toBe("/reviewer?just=approved");
    expect(m.accreditApplicationTx).toHaveBeenCalledWith(
      m.tx,
      expect.objectContaining({ reviewerId: "r3", reviewerNotes: "Good" }),
    );
    expect(m.sendEmail).toHaveBeenCalledTimes(1);
  });

  it("refuses a second approval from the same reviewer", async () => {
    m.getCurrentUser.mockResolvedValue(reviewer("r1"));
    m.tx.reviewApproval.findMany.mockResolvedValue([{ reviewerId: "r1" }, { reviewerId: "r2" }]);

    const url = await redirectOf(approveApplication(form({ applicationId: APP_ID })));

    expect(url).toBe(`/reviewer/${APP_ID}?error=already_voted`);
    expect(m.tx.reviewApproval.create).not.toHaveBeenCalled();
    expect(m.accreditApplicationTx).not.toHaveBeenCalled();
  });

  it("does not let an admin vote", async () => {
    m.getCurrentUser.mockResolvedValue(reviewer("a1", "ADMIN"));

    const url = await redirectOf(approveApplication(form({ applicationId: APP_ID })));

    expect(url).toBe(`/reviewer/${APP_ID}?error=committee_only`);
    expect(m.prisma.$transaction).not.toHaveBeenCalled();
  });

  it("redirects when a concurrent vote already decided the item under the row lock", async () => {
    m.getCurrentUser.mockResolvedValue(reviewer("r4"));
    m.tx.$queryRaw.mockResolvedValue([{ status: "APPROVED" }]);

    const url = await redirectOf(approveApplication(form({ applicationId: APP_ID })));

    expect(url).toBe(`/reviewer/${APP_ID}?error=already_decided`);
    expect(m.tx.reviewApproval.create).not.toHaveBeenCalled();
  });
});

describe("rejectApplication", () => {
  const reason = "Learning objectives are missing.";

  it("rejects and voids the round's approvals in one transaction", async () => {
    m.getCurrentUser.mockResolvedValue(reviewer("r2"));
    m.tx.courseApplication.updateMany.mockResolvedValue({ count: 1 });
    m.tx.reviewApproval.updateMany.mockResolvedValue({ count: 2 });

    const url = await redirectOf(rejectApplication(form({ applicationId: APP_ID, reason })));

    expect(url).toBe("/reviewer?just=rejected");
    expect(m.tx.courseApplication.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: APP_ID, status: "PENDING" } }),
    );
    expect(m.tx.reviewApproval.updateMany).toHaveBeenCalledWith({
      where: { courseApplicationId: APP_ID, voidedAt: null },
      data: { voidedAt: expect.any(Date) },
    });
  });

  it("does not let an admin reject", async () => {
    m.getCurrentUser.mockResolvedValue(reviewer("a1", "ADMIN"));

    const url = await redirectOf(rejectApplication(form({ applicationId: APP_ID, reason })));

    expect(url).toBe(`/reviewer/${APP_ID}?error=committee_only`);
    expect(m.prisma.$transaction).not.toHaveBeenCalled();
  });

  it("does not void anything when the accrediting vote won the race", async () => {
    m.getCurrentUser.mockResolvedValue(reviewer("r2"));
    m.tx.courseApplication.updateMany.mockResolvedValue({ count: 0 });

    const url = await redirectOf(rejectApplication(form({ applicationId: APP_ID, reason })));

    expect(url).toBe(`/reviewer/${APP_ID}?error=already_decided`);
    expect(m.tx.reviewApproval.updateMany).not.toHaveBeenCalled();
    expect(m.sendEmail).not.toHaveBeenCalled();
  });
});
