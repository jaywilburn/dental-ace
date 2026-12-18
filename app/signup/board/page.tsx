import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthFooter, AuthShell } from "@/components/entry/auth-shell";
import { PasswordInput } from "@/components/entry/password-input";
import { StatusMessage } from "@/components/entry/status-message";
import { getCurrentUser } from "@/lib/auth/session";
import { JurisdictionOptions } from "@/components/jurisdiction-options";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldRow } from "@/components/ui/field";
import { Input, NativeSelect } from "@/components/ui/input";

/*
  Public self-serve state-board sign-up. Posts to /api/auth/register-board which
  creates the auth user, finds-or-creates the board for the picked state, and
  emails a verification link. No admin gate (per the approved Phase 3 plan).

  Layout: AuthShell, the approved Juice sign-in design (app/entry.css); fields
  use components/ui (app/forms.css). Same structure as app/login/page.tsx.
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
    <AuthShell
      wide
      platform="verify"
      title="Register your state board"
      subtitle={
        <>
          Verify lets state dental boards run CE audits, send deficiency notices, and track
          resolution. First registration for a state requires a{" "}
          <span className="font-mono">.gov</span> email.
        </>
      }
    >
      {error ? <StatusMessage tone="error">{error}</StatusMessage> : null}

      <form method="POST" action="/api/auth/register-board">
        <FieldGroup className="gap-[18px]">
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
            <PasswordInput
              id="password"
              name="password"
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

          <Button type="submit" className="mt-1.5 w-full">
            Create Board Account
          </Button>
        </FieldGroup>
      </form>

      <AuthFooter>
        Already have an account?
        <Link className="entry-footer-link" href="/login">
          Sign in
        </Link>
      </AuthFooter>
    </AuthShell>
  );
}

function CheckYourEmail({ email }: { email: string }) {
  return (
    <AuthShell
      platform="verify"
      title="Confirm your email"
      subtitle={
        <>
          We sent a confirmation link to <strong>{email}</strong>. Click it to activate your board
          account and sign in. The link expires in 24 hours.
        </>
      }
    >
      <form method="POST" action="/api/auth/resend-verification">
        <input type="hidden" name="email" value={email} />
        <Button type="submit" variant="secondary" className="w-full">
          Resend the email
        </Button>
      </form>

      <AuthFooter>
        <Link className="entry-footer-link" href="/login">
          Back to sign in
        </Link>
      </AuthFooter>
    </AuthShell>
  );
}
