import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthFooter, AuthShell } from "@/components/entry/auth-shell";
import { PasswordInput } from "@/components/entry/password-input";
import { StatusMessage } from "@/components/entry/status-message";
import { getCurrentUser } from "@/lib/auth/session";
import { LICENSE_TYPE_OPTIONS } from "@/lib/protrack/reference";
import { JurisdictionOptions } from "@/components/jurisdiction-options";
import { SignupRoleSelect } from "@/components/auth/signup-role-select";
import { isValidSignupRole } from "@/lib/auth/signup-role";
import { Button } from "@/components/ui/button";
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

  Layout: AuthShell, the approved Juice sign-in design (app/entry.css); fields
  use components/ui (app/forms.css). Same structure as app/login/page.tsx.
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
    <AuthShell
      wide
      platform={as === "individual" ? "protrack" : "dentalace"}
      title="Create your DentalACE One account"
      subtitle={
        as === "individual"
          ? "Track your CE with ProTrack Free. You can add DentalACE or Verify later."
          : as === "staff"
            ? "Create your account first. After you confirm your email and sign in, request Reviewer or Admin access from your home screen."
            : "Create your account first. After you confirm your email and sign in, you'll request CE Company access from your home screen."
      }
    >
      <p className="mb-4">
        <Link href="/signup" className="entry-inline-link">
          ← Change
        </Link>
      </p>

      {error ? <StatusMessage tone="error">{error}</StatusMessage> : null}

      <form method="POST" action="/api/auth/register">
        <input type="hidden" name="as" value={as} />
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

          <Button type="submit" className="mt-1.5 w-full">
            Create Free Account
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

function RoleChooser() {
  return (
    <AuthShell title="Create your DentalACE One account" subtitle="First, what brings you here?">
      <SignupRoleSelect />

      <p className="mt-5 text-[12px] text-text-muted text-pretty">
        Every account starts on ProTrack Free. DentalACE (CE provider) and
        AADB staff access are granted after a quick approval; state boards
        self-register with a .gov email.
      </p>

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
      title="Confirm your email"
      subtitle={
        <>
          We sent a confirmation link to <strong>{email}</strong>. Click it to
          activate your account and sign in. The link expires in 24 hours.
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
