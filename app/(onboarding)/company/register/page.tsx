import type { ReactNode } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BrandMark } from "@/components/brand-mark";
import {
  FormCard,
  FormField,
  FormInput,
  FormLabel,
} from "@/components/application-form/form-controls";
import { Button, FormActions } from "@/components/ui/button";
import { Field, FieldRow } from "@/components/ui/field";
import { NativeSelect } from "@/components/ui/input";
import { requireUser } from "@/lib/auth/session";
import { JurisdictionOptions } from "@/components/jurisdiction-options";
import { registerCompany } from "@/lib/company/register-actions";

/*
  Self-serve company (CE provider) registration at /company/register.

  Lives in the (onboarding) route group, NOT under app/company/, because the
  company layout's requireDentalAce() would bounce accounts without a
  companyId to /home before they could ever register. Same URL, no portal
  shell, requireUser() floor.

  Submitting the form creates a PENDING AccessRequest; an AADB admin must
  approve it before the company is created and the user's companyId is set.
  Users with an open request land on the submitted state instead of the form.
*/

export default async function CompanyRegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; detail?: string; submitted?: string }>;
}) {
  const user = await requireUser();
  if (user.companyId) redirect("/company");

  const { error, detail, submitted } = await searchParams;
  const errorMessage =
    error === "rate_limited"
      ? "Too many attempts. Please wait a bit and try again."
      : error === "validation"
        ? (detail ?? "Check that every required field is filled in, then try again.")
        : null;

  const shell = (children: ReactNode) => (
    <main className="min-h-dvh bg-surface">
      <header className="flex items-center justify-between bg-navy px-6 py-4 text-white">
        <BrandMark tag="AADB" />
        <Link
          href="/home"
          className="rounded-md border border-white/15 px-3 py-1.5 text-[11px] font-semibold text-white/70 transition hover:border-white/30 hover:text-white"
        >
          Back to home
        </Link>
      </header>
      <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6">{children}</div>
    </main>
  );

  if (submitted) {
    return shell(
      <div className="rounded-lg border border-border bg-white px-6 py-8 text-center shadow-sm">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-ace/10 text-ace">
          <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
          </svg>
        </div>
        <h1 className="font-serif text-2xl font-bold text-navy">Request submitted</h1>
        <p className="mt-3 text-[13px] text-text-muted text-pretty max-w-sm mx-auto">
          Your CE Company access is under review. We will email you when an AADB admin approves it.
          You can keep using ProTrack from your home screen.
        </p>
        <Link
          href="/home"
          className="mt-6 inline-block rounded-md bg-navy px-5 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-navy/90"
        >
          Go to home
        </Link>
      </div>,
    );
  }

  return (
    <main className="min-h-dvh bg-surface">
      <header className="flex items-center justify-between bg-navy px-6 py-4 text-white">
        <BrandMark tag="AADB" />
        <Link
          href="/home"
          className="rounded-md border border-white/15 px-3 py-1.5 text-[11px] font-semibold text-white/70 transition hover:border-white/30 hover:text-white"
        >
          Back to home
        </Link>
      </header>

      <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
        <h1 className="font-serif text-2xl font-bold text-navy text-balance">
          Register your organization
        </h1>
        <p className="mt-1 max-w-lg text-[13px] text-text-muted text-pretty">
          Set up your organization to submit courses for AADB accreditation and
          issue certificates with DentalACE. You can buy application credits
          right after registering.
        </p>

        {errorMessage ? (
          <div className="mt-5 rounded-md border border-red-300 bg-red-50 px-4 py-2.5 text-[12px] text-red-700 text-pretty">
            <p className="font-semibold">Your organization could not be registered.</p>
            <p>{errorMessage}</p>
          </div>
        ) : null}

        <form action={registerCompany} className="mt-5 space-y-5">
          <FormCard title="Organization">
            <FormField fullWidth>
              <FormLabel required htmlFor="register-name">Organization Name</FormLabel>
              <FormInput
                id="register-name"
                name="name"
                required
                minLength={2}
                maxLength={200}
                placeholder="Texas Dental Association"
              />
            </FormField>
            <FormField>
              <FormLabel required htmlFor="register-contact-email">Contact Email</FormLabel>
              <FormInput
                id="register-contact-email"
                name="contactEmail"
                type="email"
                required
                maxLength={200}
                defaultValue={user.email}
              />
            </FormField>
            <FormField>
              <FormLabel htmlFor="register-contact-phone">Contact Phone</FormLabel>
              <FormInput
                id="register-contact-phone"
                name="contactPhone"
                type="tel"
                maxLength={40}
                placeholder="(555) 555-0100"
              />
            </FormField>
          </FormCard>

          <FormCard title="Mailing Address">
            <FormField fullWidth>
              <FormLabel required htmlFor="register-address-line1">Street Address</FormLabel>
              <FormInput
                id="register-address-line1"
                name="addressLine1"
                required
                minLength={3}
                maxLength={200}
                autoComplete="address-line1"
              />
            </FormField>
            <FormField fullWidth>
              <FormLabel htmlFor="register-address-line2">Suite / Unit</FormLabel>
              <FormInput
                id="register-address-line2"
                name="addressLine2"
                maxLength={200}
                autoComplete="address-line2"
              />
            </FormField>
            <FormField>
              <FormLabel required htmlFor="register-city">City</FormLabel>
              <FormInput
                id="register-city"
                name="city"
                required
                minLength={2}
                maxLength={100}
                autoComplete="address-level2"
              />
            </FormField>
            <FormField>
              <FieldRow>
                <Field>
                  <FormLabel required htmlFor="register-state">State/Province</FormLabel>
                  <NativeSelect
                    id="register-state"
                    name="state"
                    defaultValue=""
                    required
                  >
                    <option value="" disabled>
                      Pick a state or province
                    </option>
                    <JurisdictionOptions />
                  </NativeSelect>
                </Field>
                <Field>
                  <FormLabel required htmlFor="register-zip">ZIP/Postal Code</FormLabel>
                  {/* Shape check only: either format passes here, and the
                      server matches the format to the selected state or
                      province. The hyphen is escaped because browsers compile
                      `pattern` with the `v` flag, where a bare "-" in a
                      character class is a syntax error that silently disables
                      the whole pattern. */}
                  <FormInput
                    id="register-zip"
                    name="zip"
                    required
                    pattern="\d{5}(-\d{4})?|[A-Za-z]\d[A-Za-z][ \-]?\d[A-Za-z]\d"
                    title="US ZIP code (12345 or 12345-6789) or Canadian postal code (A1A 1A1)"
                    maxLength={10}
                    placeholder="78701 or A1A 1A1"
                    autoComplete="postal-code"
                  />
                </Field>
              </FieldRow>
            </FormField>
          </FormCard>

          <FormActions divider={false} align="end">
            <Button type="submit">Register Organization</Button>
          </FormActions>
        </form>
      </div>
    </main>
  );
}
