import Link from "next/link";
import { redirect } from "next/navigation";
import { BrandMark } from "@/components/brand-mark";
import { getCurrentUser } from "@/lib/auth/session";
import { LICENSE_TYPE_OPTIONS } from "@/lib/protrack/reference";
import { JurisdictionOptions } from "@/components/jurisdiction-options";
import { SignupRoleSelect } from "@/components/auth/signup-role-select";
import { isValidSignupRole } from "@/lib/auth/signup-role";
import { Button, FormActions } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldRow,
  FieldSet,
} from "@/components/ui/field";
import { Input, NativeSelect } from "@/components/ui/input";

/*
  Public platform sign-up. One account for DentalACE One; every new account gets
  ProTrack Free. The ProTrack license fields are optional (a CE provider can sign
  up without one). Plain HTML form posting to /api/auth/register, which sets the
  session cookie and redirects (server actions can't reliably set cookies under
  Next 16 + Turbopack). Validation errors come back via ?error=.

  Step 0: When ?as= is absent or invalid, a role-picker chooser is shown so the
  user can declare what they're here to do. The `as` param tailors the copy +
  optional license fields, and is posted back via a hidden field so a register
  error redirect can return to the right variant of this form (not the chooser).

  The form sits in a white card, so its fields use the light components/ui
  design (app/forms.css).
*/

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{
    error?: string;
    sent?: string;
    as?: string;
    email?: string;
  }>;
}) {
  const user = await getCurrentUser();
  if (user) redirect("/home");

  const { error, sent, as, email } = await searchParams;
  if (sent) return <CheckYourEmail email={sent} />;

  if (!isValidSignupRole(as)) {
    return <RoleChooser />;
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-navy px-4 py-10">
      <div className="w-full max-w-lg">
        <div className="mb-5 flex flex-col items-center text-center text-white">
          <BrandMark tag="AADB" size="lg" />
          <h1 className="mt-3 font-serif text-2xl font-bold text-balance">
            Create your DentalACE One account
          </h1>
          <p className="mt-1 max-w-sm text-[12px] text-white/55 text-pretty">
            {as === "individual"
              ? "Track your CE with ProTrack Free. You can add DentalACE or Verify later."
              : as === "staff"
                ? "Create your account first. After you confirm your email and sign in, request Reviewer or Admin access from your home screen."
                : "Create your account first. After you confirm your email and sign in, you'll request CE Company access from your home screen."}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-white p-6 shadow-sm">
          <div className="mb-4">
            <Link
              href="/signup"
              className="text-[11px] font-semibold text-text-muted hover:text-navy"
            >
              ← Change
            </Link>
          </div>

          {error ? (
            <p className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-700 text-pretty">
              {error}
            </p>
          ) : null}

          <form method="POST" action="/api/auth/register">
            <input type="hidden" name="as" value={as} />
            <FieldGroup>
              <FieldRow>
                <Field>
                  <FieldLabel htmlFor="firstName" required>
                    First name
                  </FieldLabel>
                  <Input id="firstName" name="firstName" required autoComplete="given-name" />
                </Field>
                <Field>
                  <FieldLabel htmlFor="lastName" required>
                    Last name
                  </FieldLabel>
                  <Input id="lastName" name="lastName" required autoComplete="family-name" />
                </Field>
              </FieldRow>

              <Field>
                <FieldLabel htmlFor="email" required>
                  Email
                </FieldLabel>
                <Input
                  id="email"
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  defaultValue={email ?? ""}
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="password" required>
                  Password
                </FieldLabel>
                <Input
                  id="password"
                  name="password"
                  type="password"
                  minLength={8}
                  required
                  autoComplete="new-password"
                  aria-describedby="password-hint"
                />
                <FieldDescription id="password-hint">At least 8 characters.</FieldDescription>
              </Field>

              {as === "individual" ? (
                <FieldSet>
                  <FieldLegend>
                    Track your CE{" "}
                    <span className="font-normal text-text-muted">(optional, add it now or later)</span>
                  </FieldLegend>
                  <FieldGroup>
                    <FieldRow>
                      <Field>
                        <FieldLabel htmlFor="licenseType">License type</FieldLabel>
                        <NativeSelect id="licenseType" name="licenseType" defaultValue="">
                          <option value="">Not now</option>
                          {LICENSE_TYPE_OPTIONS.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </NativeSelect>
                      </Field>
                      <Field>
                        <FieldLabel htmlFor="primaryState">Primary state/province</FieldLabel>
                        <NativeSelect id="primaryState" name="primaryState" defaultValue="">
                          <option value="">Not now</option>
                          <JurisdictionOptions />
                        </NativeSelect>
                      </Field>
                    </FieldRow>
                    <FieldRow>
                      <Field>
                        <FieldLabel htmlFor="licenseNumber">License number</FieldLabel>
                        <Input id="licenseNumber" name="licenseNumber" mono />
                      </Field>
                      <Field>
                        <FieldLabel htmlFor="inviteCode">
                          Board invite code <span className="font-normal text-text-muted">(optional)</span>
                        </FieldLabel>
                        <Input id="inviteCode" name="inviteCode" mono />
                      </Field>
                    </FieldRow>
                  </FieldGroup>
                </FieldSet>
              ) : null}
            </FieldGroup>

            <FormActions>
              <Button type="submit" className="w-full">
                Create Free Account
              </Button>
            </FormActions>
          </form>
        </div>

        <p className="mt-4 text-center text-[12px] text-white/55">
          Already have an account?{" "}
          <Link href="/login" className="font-semibold text-ace-light hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </main>
  );
}

function RoleChooser() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-navy px-4 py-10">
      <div className="w-full max-w-lg">
        <div className="mb-5 flex flex-col items-center text-center text-white">
          <BrandMark tag="AADB" size="lg" />
          <h1 className="mt-3 font-serif text-2xl font-bold text-balance">
            Create your DentalACE One account
          </h1>
          <p className="mt-1 max-w-sm text-[12px] text-white/55 text-pretty">
            First, what brings you here?
          </p>
        </div>

        <div className="rounded-xl border border-border bg-white p-6 shadow-sm">
          <SignupRoleSelect />

          <p className="mt-5 rounded-lg bg-surface px-4 py-3 text-[11px] text-text-muted text-pretty">
            Every account starts on ProTrack Free. DentalACE (CE provider) and
            AADB staff access are granted after a quick approval; state boards
            self-register with a .gov email.
          </p>
        </div>

        <p className="mt-4 text-center text-[12px] text-white/55">
          Already have an account?{" "}
          <Link href="/login" className="font-semibold text-ace-light hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </main>
  );
}

function CheckYourEmail({ email }: { email: string }) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-navy px-4 py-10">
      <div className="w-full max-w-md text-center">
        <div className="mb-5 flex flex-col items-center text-white">
          <BrandMark tag="AADB" size="lg" />
        </div>
        <div className="rounded-xl border border-border bg-white p-7">
          <span aria-hidden className="text-3xl">
            ✉️
          </span>
          <h1 className="mt-2 font-serif text-xl font-bold text-navy text-balance">
            Confirm your email
          </h1>
          <p className="mx-auto mt-2 max-w-sm text-[12px] text-text-muted text-pretty">
            We sent a confirmation link to <strong>{email}</strong>. Click it to
            activate your account and sign in. The link expires in 24 hours.
          </p>
          <form
            method="POST"
            action="/api/auth/resend-verification"
            className="mt-5"
          >
            <input type="hidden" name="email" value={email} />
            <Button type="submit" variant="secondary">
              Resend the email
            </Button>
          </form>
        </div>
        <p className="mt-4 text-center text-[12px] text-white/55">
          <Link href="/login" className="font-semibold text-ace-light hover:underline">
            Back to sign in
          </Link>
        </p>
      </div>
    </main>
  );
}
