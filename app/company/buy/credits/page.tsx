import { ConsolePageHeader as PageHeader } from "@/components/console/console-shell";
import { requireDentalAce } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { AppCoursePurchase } from "@/components/billing/app-course-purchase";

/*
  Buy Application Credits page. Course applications use the volume-tiered
  quantity picker (AppCoursePurchase), which starts the checkout flow — mock or
  real depending on env.
*/
export default async function BuyCreditsPage({
  searchParams,
}: {
  searchParams: Promise<{ need?: string }>;
}) {
  const user = await requireDentalAce();
  const { need } = await searchParams;
  const company = user.companyId
    ? await prisma.company.findUnique({
        where: { id: user.companyId },
        select: {
          applicationCredits: true,
        },
      })
    : null;
  const total = company?.applicationCredits ?? 0;

  return (
    <>
      <PageHeader
        title="Buy Application Credits"
        subtitle={`Current balance: ${total} credit${total === 1 ? "" : "s"} · Credits never expire`}
      />

      {need === "credits" ? (
        <p className="banner banner-warn" role="status">
          You need at least one application credit before you can start a new application. Pick a quantity
          below to get going.
        </p>
      ) : null}

      <section className="panel">
        <h2 className="panel-heading">What is an application credit?</h2>
        <p className="field-hint" style={{ marginTop: -8 }}>
          Each credit allows you to submit one course for AADB accreditation review. Pricing is per course
          and drops with volume.
        </p>
      </section>

      <AppCoursePurchase />

      <p className="field-hint" style={{ marginTop: 18, textAlign: "center" }}>
        Powered by Stripe · Secure checkout
      </p>
    </>
  );
}
