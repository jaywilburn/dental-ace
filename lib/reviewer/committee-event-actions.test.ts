import { describe, it, expect, vi, beforeEach } from "vitest";

/*
  Committee approval on events: an early vote leaves the event PENDING (no
  Event ID, no email), the third finalizes it, admins cannot vote, and a
  rejection voids the round.
*/

const m = vi.hoisted(() => {
  const tx = {
    $executeRaw: vi.fn(),
    $queryRaw: vi.fn(),
    reviewApproval: { findMany: vi.fn(), create: vi.fn(), updateMany: vi.fn() },
    event: { findFirst: vi.fn(), updateMany: vi.fn() },
  };
  return {
    tx,
    getCurrentUser: vi.fn(),
    prisma: {
      event: { findUnique: vi.fn() },
      $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
    },
    redirect: vi.fn((url: string): never => {
      throw new Error(`NEXT_REDIRECT:${url}`);
    }),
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
vi.mock("@/lib/storage", () => ({ uploadToStorage: vi.fn() }));
vi.mock("@/lib/pdf/approval-letter", () => ({ renderApprovalLetterPdf: vi.fn(async () => Buffer.from("")) }));
vi.mock("@/lib/qrcode", () => ({ renderQrPng: vi.fn(async () => Buffer.from("")) }));
vi.mock("@/lib/admin/letter-settings", () => ({ getLetterSignatory: vi.fn(async () => ({})) }));
vi.mock("@/lib/reviewer/accredit", () => ({
  accreditApplicationTx: vi.fn(),
  renderCourseAssets: vi.fn(),
}));
vi.mock("@/emails/application-approved", () => ({
  default: Object.assign(vi.fn(() => null), { subject: vi.fn(() => "Approved") }),
}));
vi.mock("@/emails/application-rejected", () => ({
  default: Object.assign(vi.fn(() => null), { subject: vi.fn(() => "Rejected") }),
}));

import { approveEvent, rejectEvent } from "@/lib/reviewer/event-actions";

const EV_ID = "22222222-2222-2222-2222-222222222222";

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
  m.prisma.event.findUnique.mockResolvedValue({
    id: EV_ID,
    name: "Spring Summit",
    status: "PENDING",
    eventType: "FULL_PER_COURSE",
    totalHours: 6,
    attendeeLinkToken: "evtok",
    submittedAt: new Date("2026-12-01"),
    createdAt: new Date("2026-12-01"),
    company: { id: "co-1", name: "UpLevel Partners", users: [{ email: "host@example.com" }] },
    sessionApplications: [],
    sessions: [],
  });
  m.tx.$queryRaw.mockResolvedValue([{ status: "PENDING" }]);
  m.tx.event.findFirst.mockResolvedValue(null);
  m.tx.event.updateMany.mockResolvedValue({ count: 1 });
});

describe("approveEvent (committee vote)", () => {
  it("records an early vote without assigning an Event ID", async () => {
    m.getCurrentUser.mockResolvedValue({ id: "r1", staffRole: "REVIEWER" });
    m.tx.reviewApproval.findMany.mockResolvedValue([]);

    const url = await redirectOf(approveEvent(form({ eventId: EV_ID })));

    expect(url).toBe("/reviewer?just=voted&count=1");
    expect(m.tx.reviewApproval.create).toHaveBeenCalledWith({
      data: { eventId: EV_ID, reviewerId: "r1", notes: null },
    });
    expect(m.tx.event.updateMany).not.toHaveBeenCalled();
    expect(m.sendEmail).not.toHaveBeenCalled();
  });

  it("approves the event on the third vote", async () => {
    m.getCurrentUser.mockResolvedValue({ id: "r3", staffRole: "REVIEWER" });
    m.tx.reviewApproval.findMany.mockResolvedValue([{ reviewerId: "r1" }, { reviewerId: "r2" }]);

    const url = await redirectOf(approveEvent(form({ eventId: EV_ID })));

    expect(url).toBe("/reviewer?just=approved");
    expect(m.tx.event.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: EV_ID, status: "PENDING" },
        data: expect.objectContaining({ status: "APPROVED", reviewedById: "r3" }),
      }),
    );
    expect(m.sendEmail).toHaveBeenCalledTimes(1);
  });

  it("does not let an admin vote", async () => {
    m.getCurrentUser.mockResolvedValue({ id: "a1", staffRole: "ADMIN" });
    const url = await redirectOf(approveEvent(form({ eventId: EV_ID })));
    expect(url).toBe(`/reviewer/events/${EV_ID}?error=committee_only`);
    expect(m.prisma.$transaction).not.toHaveBeenCalled();
  });
});

describe("rejectEvent", () => {
  it("rejects and voids the round's approvals", async () => {
    m.getCurrentUser.mockResolvedValue({ id: "r2", staffRole: "REVIEWER" });
    m.tx.reviewApproval.updateMany.mockResolvedValue({ count: 1 });

    const url = await redirectOf(rejectEvent(form({ eventId: EV_ID, reason: "Sessions lack objectives." })));

    expect(url).toBe("/reviewer?just=rejected");
    expect(m.tx.reviewApproval.updateMany).toHaveBeenCalledWith({
      where: { eventId: EV_ID, voidedAt: null },
      data: { voidedAt: expect.any(Date) },
    });
  });
});
