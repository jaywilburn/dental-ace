import { describe, it, expect, vi, beforeEach } from "vitest";
import { render } from "@react-email/components";
import { API_BLOCKED_COPY } from "@/emails/cert-link-blocked";
import { recordBlockedVisit, notifyCertWaitlist, sweepCertWaitlists, type WaitlistDeps } from "@/lib/attend/cert-waitlist";

/*
  Core of the zero-balance path. The DB is a small fake with only the calls the
  core makes, so the tests pin behavior (who is emailed, what is claimed, what
  is released on failure) rather than Prisma plumbing.
*/

const NOW = new Date("2026-12-12T15:00:00Z");
const FUTURE = new Date("2027-06-01T00:00:00Z");
const PAST = new Date("2026-01-01T00:00:00Z");
const BASE = "https://www.dentalace.org";

type Entry = {
  id: string;
  companyId: string;
  attendeeName: string;
  attendeeEmail: string;
  notifiedAt: Date | null;
  lastError: string | null;
  course: { attendeeLinkToken: string; expiresAt: Date; retiredAt: Date | null; application: { courseTitle: string | null } } | null;
  event: { attendeeLinkToken: string; status: string; expiresAt: Date | null; name: string } | null;
};

function makeDeps(opts: {
  company?: { name: string; certBalance: number; users: { email: string }[] } | null;
  entries?: Entry[];
  logInserted?: number;
  sendEmail?: WaitlistDeps["sendEmail"];
}) {
  const entries = opts.entries ?? [];
  const sendEmail = opts.sendEmail ?? vi.fn(async () => {});
  const createMany = vi.fn(async () => ({ count: opts.logInserted ?? 1 }));
  const db = {
    notificationLog: { createMany },
    company: {
      findUnique: vi.fn(async () => (opts.company === undefined ? null : opts.company)),
    },
    certWaitlistEntry: {
      findMany: vi.fn(async (args: { where: { companyId?: string; notifiedAt: null }; distinct?: string[] }) => {
        const pending = entries.filter((e) => e.notifiedAt === null && (!args.where.companyId || e.companyId === args.where.companyId));
        if (args.distinct) return [...new Set(pending.map((e) => e.companyId))].map((companyId) => ({ companyId }));
        return pending;
      }),
      updateMany: vi.fn(async (args: { where: { id: string; notifiedAt?: null }; data: Partial<Entry> }) => {
        const e = entries.find((x) => x.id === args.where.id);
        if (!e) return { count: 0 };
        if (args.where.notifiedAt === null && e.notifiedAt !== null) return { count: 0 };
        Object.assign(e, args.data);
        return { count: 1 };
      }),
    },
  };
  const deps: WaitlistDeps = {
    db: db as unknown as WaitlistDeps["db"],
    sendEmail,
    baseUrl: BASE,
    opsEmails: ["info@dentalace.org"],
    now: () => NOW,
  };
  return { deps, db, sendEmail, entries };
}

function courseEntry(id: string, over: Partial<Entry> = {}): Entry {
  return {
    id,
    companyId: "c1",
    attendeeName: `Student ${id}`,
    attendeeEmail: `${id}@example.com`,
    notifiedAt: null,
    lastError: null,
    course: { attendeeLinkToken: `tok-${id}`, expiresAt: FUTURE, retiredAt: null, application: { courseTitle: "Implant Basics" } },
    event: null,
    ...over,
  };
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("recordBlockedVisit", () => {
  const visit = { companyId: "c1", kind: "course" as const, title: "Implant Basics", idNumber: "ACE-LEG-00030" };

  it("emails the account holders and AADB on the first blocked visit of the day", async () => {
    const { deps, db, sendEmail } = makeDeps({
      company: { name: "Young Surgical", certBalance: 0, users: [{ email: "owner@ys.com" }] },
    });
    await expect(recordBlockedVisit(visit, deps)).resolves.toBe("alerted");
    expect(db.notificationLog.createMany).toHaveBeenCalledWith({
      data: [{ companyId: "c1", kind: "cert_link_blocked", refId: "c1", periodKey: "2026-12-12" }],
      skipDuplicates: true,
    });
    expect(sendEmail).toHaveBeenCalledTimes(1);
    const msg = vi.mocked(sendEmail).mock.calls[0][0];
    expect(msg.to).toEqual(["owner@ys.com", "info@dentalace.org"]);
    expect(msg.subject).toBe("A student could not get a certificate from Young Surgical · DentalACE");
  });

  it("does not say the student opened our link when the refusal came through the API", async () => {
    const { deps, sendEmail } = makeDeps({ company: { name: "AROMS", certBalance: 0, users: [] } });
    await recordBlockedVisit({ ...visit, viaApi: true }, deps);
    const html = await render(vi.mocked(sendEmail).mock.calls[0][0].react);
    expect(html).toContain(API_BLOCKED_COPY);
    expect(html).not.toContain("They can leave their name and email");
  });

  it("keeps the attendee link wording for a page visit", async () => {
    const { deps, sendEmail } = makeDeps({ company: { name: "AROMS", certBalance: 0, users: [] } });
    await recordBlockedVisit(visit, deps);
    const html = await render(vi.mocked(sendEmail).mock.calls[0][0].react);
    expect(html).toContain("They can leave their name and email");
    expect(html).not.toContain(API_BLOCKED_COPY);
  });

  it("sends nothing on later visits the same day", async () => {
    const { deps, sendEmail } = makeDeps({
      company: { name: "Young Surgical", certBalance: 0, users: [] },
      logInserted: 0,
    });
    await expect(recordBlockedVisit(visit, deps)).resolves.toBe("throttled");
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("emails only AADB when the provider has no account holder", async () => {
    const { deps, sendEmail } = makeDeps({ company: { name: "Ditron", certBalance: 0, users: [] } });
    await recordBlockedVisit(visit, deps);
    expect(vi.mocked(sendEmail).mock.calls[0][0].to).toEqual(["info@dentalace.org"]);
  });

  it("never throws to the attendee page when the send fails", async () => {
    const { deps } = makeDeps({
      company: { name: "Ditron", certBalance: 0, users: [] },
      sendEmail: vi.fn(async () => {
        throw new Error("resend down");
      }),
    });
    await expect(recordBlockedVisit(visit, deps)).resolves.toBe("failed");
  });
});

describe("notifyCertWaitlist", () => {
  it("does nothing while the balance is still zero", async () => {
    const { deps, sendEmail, entries } = makeDeps({
      company: { name: "Young Surgical", certBalance: 0, users: [] },
      entries: [courseEntry("a")],
    });
    await expect(notifyCertWaitlist("c1", deps)).resolves.toEqual({ sent: 0, failed: 0, closed: 0 });
    expect(sendEmail).not.toHaveBeenCalled();
    expect(entries[0].notifiedAt).toBeNull();
  });

  it("emails each waiting student their link and marks them notified", async () => {
    const eventEntry = courseEntry("b", {
      course: null,
      event: { attendeeLinkToken: "evtok", status: "APPROVED", expiresAt: FUTURE, name: "Spring Summit" },
    });
    const { deps, sendEmail, entries } = makeDeps({
      company: { name: "Young Surgical", certBalance: 50, users: [] },
      entries: [courseEntry("a"), eventEntry],
    });
    await expect(notifyCertWaitlist("c1", deps)).resolves.toEqual({ sent: 2, failed: 0, closed: 0 });
    const calls = vi.mocked(sendEmail).mock.calls.map((c) => c[0]);
    expect(calls[0].to).toBe("a@example.com");
    expect(calls[0].subject).toBe("Certificates are available for Implant Basics");
    expect(calls[1].to).toBe("b@example.com");
    expect(calls[1].subject).toBe("Certificates are available for Spring Summit");
    expect(entries.every((e) => e.notifiedAt?.getTime() === NOW.getTime())).toBe(true);
  });

  it("skips and keeps waiting a student whose course has since closed", async () => {
    const closed = courseEntry("a", {
      course: { attendeeLinkToken: "t", expiresAt: PAST, retiredAt: null, application: { courseTitle: "Old" } },
    });
    const { deps, sendEmail, entries } = makeDeps({
      company: { name: "Young Surgical", certBalance: 50, users: [] },
      entries: [closed],
    });
    await expect(notifyCertWaitlist("c1", deps)).resolves.toEqual({ sent: 0, failed: 0, closed: 1 });
    expect(sendEmail).not.toHaveBeenCalled();
    expect(entries[0].notifiedAt).toBeNull();
  });

  it("does not email a student another run already claimed", async () => {
    const { deps, db, sendEmail } = makeDeps({
      company: { name: "Young Surgical", certBalance: 50, users: [] },
      entries: [courseEntry("a")],
    });
    db.certWaitlistEntry.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(notifyCertWaitlist("c1", deps)).resolves.toEqual({ sent: 0, failed: 0, closed: 0 });
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("releases the claim and records the error when the send fails, so a later run retries", async () => {
    const { deps, entries } = makeDeps({
      company: { name: "Young Surgical", certBalance: 50, users: [] },
      entries: [courseEntry("a")],
      sendEmail: vi.fn(async () => {
        throw new Error("resend down");
      }),
    });
    await expect(notifyCertWaitlist("c1", deps)).resolves.toEqual({ sent: 0, failed: 1, closed: 0 });
    expect(entries[0].notifiedAt).toBeNull();
    expect(entries[0].lastError).toBe("resend down");
  });
});

describe("sweepCertWaitlists", () => {
  it("notifies every company that has waiting students and a balance again", async () => {
    const { deps, sendEmail } = makeDeps({
      company: { name: "Young Surgical", certBalance: 10, users: [] },
      entries: [courseEntry("a"), courseEntry("b")],
    });
    await expect(sweepCertWaitlists(deps)).resolves.toEqual({ companies: 1, sent: 2, failed: 0, closed: 0 });
    expect(sendEmail).toHaveBeenCalledTimes(2);
  });
});
