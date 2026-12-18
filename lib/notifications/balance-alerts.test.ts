import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  sendBalanceCrossing,
  sendBalanceReminder,
  type BalanceAlertDeps,
} from "@/lib/notifications/balance-alerts";

/*
  Certificate balance emails to a provider. Two triggers share one sender:
  a CROSSING (a certificate issue just landed the balance on the alert
  threshold or on zero, sent straight away) and a REMINDER (the daily cron,
  every 7 days while the balance stays low or at zero). AADB is copied on one
  email only: the crossing to zero. The DB is a small fake with only the calls
  the core makes.
*/

const NOW = new Date("2026-12-18T12:02:00.000Z");
const BASE = "https://www.dentalace.org";
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 24 * 60 * 60 * 1000);

type Company = {
  id: string;
  name: string;
  certBalance: number;
  certAlertThreshold: number;
  users: { email: string }[];
};

function company(over: Partial<Company> = {}): Company {
  return {
    id: "c1",
    name: "Pearl, Inc.",
    certBalance: 25,
    certAlertThreshold: 25,
    users: [{ email: "owner@pearl.com" }],
    ...over,
  };
}

function makeDeps(opts: {
  company?: Company | null;
  lastSentAt?: Date | null;
  logInserted?: number;
  sendEmail?: BalanceAlertDeps["sendEmail"];
} = {}) {
  const sendEmail = opts.sendEmail ?? vi.fn(async () => {});
  const db = {
    company: { findUnique: vi.fn(async () => (opts.company === undefined ? null : opts.company)) },
    notificationLog: {
      findFirst: vi.fn(async () => (opts.lastSentAt ? { sentAt: opts.lastSentAt } : null)),
      createMany: vi.fn(async () => ({ count: opts.logInserted ?? 1 })),
    },
  };
  const deps: BalanceAlertDeps = {
    db: db as unknown as BalanceAlertDeps["db"],
    sendEmail,
    baseUrl: BASE,
    opsEmails: ["info@dentalace.org"],
    now: () => NOW,
  };
  return { deps, db, sendEmail };
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("sendBalanceCrossing", () => {
  it("emails the account holders the moment the balance reaches the threshold", async () => {
    const { deps, db, sendEmail } = makeDeps({ company: company() });
    await expect(sendBalanceCrossing("c1", "low", deps)).resolves.toBe("sent");
    expect(sendEmail).toHaveBeenCalledTimes(1);
    const msg = vi.mocked(sendEmail).mock.calls[0][0];
    expect(msg.to).toEqual(["owner@pearl.com"]);
    expect(msg.subject).toBe("Certificate balance low (25 left) · DentalACE");
    // Timestamped, not dated: a top-up and a second run-down on the same day
    // is a new crossing and must not be swallowed as a duplicate.
    expect(db.notificationLog.createMany).toHaveBeenCalledWith({
      data: [{ companyId: "c1", kind: "low_balance", refId: "c1", periodKey: NOW.toISOString() }],
      skipDuplicates: true,
    });
  });

  it("emails the account holders and AADB the moment the balance reaches zero", async () => {
    const { deps, db, sendEmail } = makeDeps({ company: company({ certBalance: 0 }) });
    await expect(sendBalanceCrossing("c1", "exhausted", deps)).resolves.toBe("sent");
    const msg = vi.mocked(sendEmail).mock.calls[0][0];
    expect(msg.to).toEqual(["owner@pearl.com", "info@dentalace.org"]);
    expect(msg.subject).toBe("Certificate balance depleted for Pearl, Inc. · DentalACE");
    expect(db.notificationLog.createMany).toHaveBeenCalledWith({
      data: [{ companyId: "c1", kind: "balance_exhausted", refId: "c1", periodKey: NOW.toISOString() }],
      skipDuplicates: true,
    });
  });

  it("emails only AADB at zero when the provider has no account holder", async () => {
    const { deps, sendEmail } = makeDeps({ company: company({ certBalance: 0, users: [] }) });
    await expect(sendBalanceCrossing("c1", "exhausted", deps)).resolves.toBe("sent");
    expect(vi.mocked(sendEmail).mock.calls[0][0].to).toEqual(["info@dentalace.org"]);
  });

  it("sends nothing and claims nothing for a low balance with no account holder", async () => {
    const { deps, db, sendEmail } = makeDeps({ company: company({ users: [] }) });
    await expect(sendBalanceCrossing("c1", "low", deps)).resolves.toBe("no_recipient");
    expect(sendEmail).not.toHaveBeenCalled();
    expect(db.notificationLog.createMany).not.toHaveBeenCalled();
  });

  it("sends nothing when the provider topped up before the alert ran", async () => {
    const { deps, db, sendEmail } = makeDeps({ company: company({ certBalance: 525 }) });
    await expect(sendBalanceCrossing("c1", "low", deps)).resolves.toBe("not_due");
    expect(sendEmail).not.toHaveBeenCalled();
    expect(db.notificationLog.createMany).not.toHaveBeenCalled();
  });

  it("leaves a low alert to the zero alert when the balance has already run out", async () => {
    const { deps, sendEmail } = makeDeps({ company: company({ certBalance: 0 }) });
    await expect(sendBalanceCrossing("c1", "low", deps)).resolves.toBe("not_due");
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("sends nothing when the same alert was already claimed", async () => {
    const { deps, sendEmail } = makeDeps({ company: company(), logInserted: 0 });
    await expect(sendBalanceCrossing("c1", "low", deps)).resolves.toBe("duplicate");
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("never throws when the send fails, because the certificate is already issued", async () => {
    const sendEmail = vi.fn(async () => {
      throw new Error("resend down");
    });
    const { deps } = makeDeps({ company: company(), sendEmail });
    await expect(sendBalanceCrossing("c1", "low", deps)).resolves.toBe("failed");
  });

  it("reports a missing company without throwing", async () => {
    const { deps, sendEmail } = makeDeps({ company: null });
    await expect(sendBalanceCrossing("c1", "low", deps)).resolves.toBe("not_due");
    expect(sendEmail).not.toHaveBeenCalled();
  });
});

describe("sendBalanceReminder", () => {
  it("sends the low reminder when none was ever sent, keyed by the UTC day", async () => {
    const { deps, db, sendEmail } = makeDeps();
    await expect(sendBalanceReminder(company({ certBalance: 12 }), deps)).resolves.toEqual({
      kind: "low",
      outcome: "sent",
    });
    expect(vi.mocked(sendEmail).mock.calls[0][0].subject).toBe("Certificate balance low (12 left) · DentalACE");
    expect(db.notificationLog.createMany).toHaveBeenCalledWith({
      data: [{ companyId: "c1", kind: "low_balance", refId: "c1", periodKey: "2026-12-18" }],
      skipDuplicates: true,
    });
  });

  it("stays quiet for 7 days after the last email of that kind, crossing emails included", async () => {
    const { deps, db, sendEmail } = makeDeps({ lastSentAt: daysAgo(1) });
    await expect(sendBalanceReminder(company({ certBalance: 12 }), deps)).resolves.toEqual({
      kind: "low",
      outcome: "cooldown",
    });
    expect(db.notificationLog.findFirst).toHaveBeenCalledWith({
      where: { companyId: "c1", kind: "low_balance" },
      orderBy: { sentAt: "desc" },
      select: { sentAt: true },
    });
    expect(sendEmail).not.toHaveBeenCalled();
    expect(db.notificationLog.createMany).not.toHaveBeenCalled();
  });

  it("reminds again once 7 days have passed", async () => {
    const { deps, sendEmail } = makeDeps({ lastSentAt: daysAgo(7) });
    await expect(sendBalanceReminder(company({ certBalance: 12 }), deps)).resolves.toEqual({
      kind: "low",
      outcome: "sent",
    });
    expect(sendEmail).toHaveBeenCalledTimes(1);
  });

  it("sends the weekly zero-balance reminder to the account holders only, without AADB", async () => {
    const { deps, sendEmail } = makeDeps();
    await expect(sendBalanceReminder(company({ certBalance: 0 }), deps)).resolves.toEqual({
      kind: "exhausted",
      outcome: "sent",
    });
    expect(vi.mocked(sendEmail).mock.calls[0][0].to).toEqual(["owner@pearl.com"]);
  });

  it("sends and claims nothing for a zero-balance reminder when the provider has no account holder", async () => {
    const { deps, db, sendEmail } = makeDeps();
    await expect(sendBalanceReminder(company({ certBalance: 0, users: [] }), deps)).resolves.toEqual({
      kind: "exhausted",
      outcome: "no_recipient",
    });
    expect(sendEmail).not.toHaveBeenCalled();
    expect(db.notificationLog.createMany).not.toHaveBeenCalled();
  });

  it("does nothing above the threshold", async () => {
    const { deps, db, sendEmail } = makeDeps();
    await expect(sendBalanceReminder(company({ certBalance: 26 }), deps)).resolves.toEqual({
      kind: null,
      outcome: "not_due",
    });
    expect(db.notificationLog.findFirst).not.toHaveBeenCalled();
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("reports a failed send instead of throwing, so one provider cannot stop the run", async () => {
    const sendEmail = vi.fn(async () => {
      throw new Error("resend down");
    });
    const { deps } = makeDeps({ sendEmail });
    await expect(sendBalanceReminder(company({ certBalance: 0 }), deps)).resolves.toEqual({
      kind: "exhausted",
      outcome: "failed",
    });
  });
});
