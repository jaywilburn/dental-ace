import { ConsolePageHeader as PageHeader } from "@/components/console/console-shell";
import { requireDentalAce } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { CERT_BUNDLE_SKUS, formatPrice } from "@/lib/billing/catalog";
import { startCheckout } from "@/lib/billing/start-checkout";

/*
  Buy Certificate Bundles page. Renders the seven cert-bundle SKUs from the
  catalog. The 1,500-pack carries the "BEST VALUE" badge.
*/
export default async function BuyCertsPage() {
  const user = await requireDentalAce();
  const certBalance = user.companyId
    ? (
        await prisma.company.findUnique({
          where: { id: user.companyId },
          select: { certBalance: true },
        })
      )?.certBalance ?? 0
    : 0;

  return (
    <>
      <PageHeader
        title="Buy Certificate Bundles"
        subtitle={`Current balance: ${certBalance.toLocaleString("en-US")} certificate${certBalance === 1 ? "" : "s"} · Certificates never expire · Shared across all courses`}
      />

      <div className="price-grid">
        {CERT_BUNDLE_SKUS.map((sku) => (
          <form key={sku.id} action={startCheckout}>
            <input type="hidden" name="skuId" value={sku.id} />
            <button type="submit" className={sku.badge ? "price-card is-featured" : "price-card"}>
              {sku.badge ? <span className="price-badge">{sku.badge}</span> : null}
              <span className="kpi-label">{sku.name}</span>
              <span className="price-amount">{formatPrice(sku.amountCents)}</span>
              <span className="field-hint">{sku.blurb}</span>
            </button>
          </form>
        ))}
      </div>

      <section className="panel" style={{ marginTop: 18 }}>
        <h2 className="panel-heading">How bundles work</h2>
        <p className="field-hint" style={{ marginTop: -8 }}>
          Certificates are issued to attendees from your shared balance across all courses. Each bundle you
          buy is added to that balance.
        </p>
      </section>
    </>
  );
}
