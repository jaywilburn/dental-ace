import { describe, it, expect, vi } from "vitest";
import { proPaymentFromInvoice, recordProPayment, splitRevenue, AADB_SHARE_PERCENT } from "@/lib/billing/pro-payments";

describe("proPaymentFromInvoice", () => {
  it("reads the subscription from the newer parent.subscription_details shape", () => {
    const row = proPaymentFromInvoice(
      {
        id: "in_1",
        amount_paid: 700,
        currency: "USD",
        customer: "cus_1",
        parent: { subscription_details: { subscription: "sub_1" } },
        status_transitions: { paid_at: 1_765_000_000 },
      },
      1_700_000_000,
    );
    expect(row).toEqual({
      stripeInvoiceId: "in_1",
      stripeSubscriptionId: "sub_1",
      stripeCustomerId: "cus_1",
      amountCents: 700,
      currency: "usd",
      paidAt: new Date(1_765_000_000 * 1000),
    });
  });

  it("falls back to the legacy subscription field and the event time", () => {
    const row = proPaymentFromInvoice(
      { id: "in_2", amount_paid: 6700, subscription: { id: "sub_2" }, customer: { id: "cus_2" } },
      1_700_000_000,
    );
    expect(row.stripeSubscriptionId).toBe("sub_2");
    expect(row.stripeCustomerId).toBe("cus_2");
    expect(row.paidAt).toEqual(new Date(1_700_000_000 * 1000));
    expect(row.currency).toBe("usd");
  });
});

describe("recordProPayment", () => {
  it("skips duplicates so a redelivered invoice is counted once", async () => {
    const createMany = vi.fn().mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });
    const db = { proPayment: { createMany } };
    const row = proPaymentFromInvoice({ id: "in_3", amount_paid: 700 }, 1);
    expect(await recordProPayment(db, row)).toBe(true);
    expect(await recordProPayment(db, row)).toBe(false);
    expect(createMany.mock.calls[0][0]).toMatchObject({ skipDuplicates: true });
  });
});

describe("splitRevenue", () => {
  it("gives AADB 25% and rounds per payment like the transfer does", () => {
    expect(AADB_SHARE_PERCENT).toBe(25);
    // 700 -> 525 partner; 6700 -> 5025 partner.
    expect(splitRevenue([700, 6700])).toEqual({ grossCents: 7400, partnerCents: 5550, aadbCents: 1850 });
    expect(splitRevenue([])).toEqual({ grossCents: 0, partnerCents: 0, aadbCents: 0 });
  });
});
