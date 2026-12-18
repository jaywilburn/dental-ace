import { REVSHARE_PERCENT, revshareAmountCents } from "@/lib/billing/revshare";

/*
  ProTrack Pro payment ledger (pro_payments). The invoice.payment_succeeded
  webhook records every paid Pro invoice here before it attempts the revshare
  transfer, so /admin/protrack-pro can show revenue without calling Stripe.
  Idempotent on the invoice id: Stripe redelivers the event when the transfer
  fails, and the retry must not count the payment twice.
*/

/** The fields we read off a Stripe Invoice (subscription id moved in newer API versions). */
export type ProInvoiceLike = {
  id: string;
  amount_paid?: number | null;
  currency?: string | null;
  customer?: string | { id: string } | null;
  subscription?: string | { id: string } | null;
  parent?: { subscription_details?: { subscription?: string | { id: string } | null } | null } | null;
  status_transitions?: { paid_at?: number | null } | null;
};

export type ProPaymentRow = {
  stripeInvoiceId: string;
  stripeSubscriptionId: string | null;
  stripeCustomerId: string | null;
  amountCents: number;
  currency: string;
  paidAt: Date;
};

const idOf = (v: string | { id: string } | null | undefined): string | null =>
  !v ? null : typeof v === "string" ? v : v.id;

/** Map a paid invoice to a ledger row. eventCreated (unix seconds) is the fallback paid time. */
export function proPaymentFromInvoice(invoice: ProInvoiceLike, eventCreated: number): ProPaymentRow {
  const paidAtSec = invoice.status_transitions?.paid_at ?? eventCreated;
  return {
    stripeInvoiceId: invoice.id,
    stripeSubscriptionId:
      idOf(invoice.parent?.subscription_details?.subscription) ?? idOf(invoice.subscription),
    stripeCustomerId: idOf(invoice.customer),
    amountCents: invoice.amount_paid ?? 0,
    currency: (invoice.currency ?? "usd").toLowerCase(),
    paidAt: new Date(paidAtSec * 1000),
  };
}

export type ProPaymentDb = {
  proPayment: {
    createMany(args: { data: ProPaymentRow[]; skipDuplicates: boolean }): Promise<{ count: number }>;
  };
};

/** Insert once; a redelivered invoice is a no-op. Returns true when this call recorded it. */
export async function recordProPayment(db: ProPaymentDb, row: ProPaymentRow): Promise<boolean> {
  const { count } = await db.proPayment.createMany({ data: [row], skipDuplicates: true });
  return count > 0;
}

export type RevenueSplit = { grossCents: number; partnerCents: number; aadbCents: number };

/**
 * Gross revenue split the same way the revshare transfer splits each charge:
 * the partner (John Stamper Media) gets REVSHARE_PERCENT of each payment,
 * rounded per payment, and AADB keeps the rest. AADB's share is before Stripe
 * processing fees, which AADB absorbs.
 */
export function splitRevenue(amounts: number[]): RevenueSplit {
  let grossCents = 0;
  let partnerCents = 0;
  for (const a of amounts) {
    grossCents += a;
    partnerCents += revshareAmountCents(a);
  }
  return { grossCents, partnerCents, aadbCents: grossCents - partnerCents };
}

export const AADB_SHARE_PERCENT = 100 - REVSHARE_PERCENT;
