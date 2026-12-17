import Link from "next/link";
import { redirect } from "next/navigation";
import { BrandMark } from "@/components/brand-mark";
import { getCurrentUser } from "@/lib/auth/session";
import { JurisdictionOptions } from "@/components/jurisdiction-options";
import { Button, FormActions } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldRow } from "@/components/ui/field";
import { Input, NativeSelect } from "@/components/ui/input";

/*
  Public self-serve state-board sign-up. Posts to /api/auth/register-board which
  creates the auth user, finds-or-creates the board for the picked state, and
  emails a verification link. No admin gate (per the approved Phase 3 plan).
  Fields use the light components/ui design (app/forms.css) in a white card.
*/

export default async function BoardSignupPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; sent?: string }>;
}) {
  const user = await getCurrentUser();
  if (user?.verifyAccess) redirect("/board");
  if (user) redirect("/home");

  const { error, sent } = await searchParams;
  if (sent) return <CheckYourEmail email={sent} />;

  return (
    <main className="flex min-h-dvh items-center justify-center bg-navy px-4 py-10">
      <div className="w-full max-w-lg">
        <div className="mb-5 flex flex-col items-center text-center text-white">
          <BrandMark tag="AADB" size="lg" />
          <h1 className="mt-3 font-serif text-2xl font-bold text-balance">
            Register your state board
          </h1>
          <p className="mt-1 max-w-sm text-[12px] text-white/55 text-pretty">
            Verify lets state dental boards run CE audits, send
            deficiency notices, and track resolution. First registration for
            a state requires a <span className="font-mono">.gov</span> email.
          </p>
        </div>

        <div className="rounded-xl border border-border bg-white p-6 shadow-sm">
          {error ? (
            <p className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-700 text-pretty">
              {error}
            </p>
          ) : null}

          <form method="POST" action="/api/auth/register-board">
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
                <Input id="email" name="email" type="email" required autoComplete="email" />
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

              <FieldRow>
                <Field>
                  <FieldLabel htmlFor="state" required>
                    State/province
                  </FieldLabel>
                  <NativeSelect id="state" name="state" defaultValue="" required>
                    <option value="" disabled>
                      Pick a state or province
                    </option>
                    <JurisdictionOptions />
                  </NativeSelect>
                </Field>
                <Field>
                  <FieldLabel htmlFor="boardName" required>
                    Board name
                  </FieldLabel>
                  <Input
                    id="boardName"
                    name="boardName"
                    required
                    placeholder="State Board of Dental Examiners"
                    minLength={3}
                    maxLength={160}
                  />
                </Field>
              </FieldRow>
            </FieldGroup>

            <FormActions>
              <Button type="submit" className="w-full">
                Create Board Account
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
            activate your board account and sign in. The link expires in 24
            hours.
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
