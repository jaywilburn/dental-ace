import { ConsolePageHeader } from "@/components/console/console-shell";
import { CertUploadForm } from "@/components/protrack/cert-upload-form";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { parseCategories } from "@/lib/protrack/progress";

/*
  Manual certificate upload. DentalACE certificates sync automatically; this is
  for everything else (ADA CERP, AGD PACE, state board, other accredited CE).
  Category options come from the user's own state requirement so uploads file
  directly against their compliance buckets; the generic fallback list inside
  CertUploadForm covers states that are not loaded yet.
*/
export default async function UploadCertificatePage() {
  const user = await requireUser();

  const primary = await prisma.userLicense.findFirst({
    where: { licenseeId: user.id, isPrimary: true },
    select: { state: true, licenseType: true },
  });
  const requirement = primary
    ? await prisma.stateRequirement.findUnique({
        where: { state_licenseType: { state: primary.state, licenseType: primary.licenseType } },
        select: { categories: true },
      })
    : null;
  const stateCategories = requirement ? parseCategories(requirement.categories).map((c) => c.name) : [];

  return (
    <div className="page-wide">
      <ConsolePageHeader
        title="Upload Certificate"
        subtitle="Add a CE certificate from any accredited provider. It is filed under the matching category for you."
      />
      <section className="panel">
        <CertUploadForm categoryOptions={stateCategories.length ? stateCategories : undefined} />
      </section>
      <p className="banner" style={{ marginTop: 18 }}>
        Files are stored privately and shared only through short-lived links. ADA CERP and AGD PACE certificates are
        accepted automatically; other uploads show as pending until they are reviewed. Categories that must be taken
        in person (such as sedation) only count with the Live/In Person delivery format.
      </p>
    </div>
  );
}
