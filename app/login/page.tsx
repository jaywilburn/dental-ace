import Link from "next/link";
import { redirect } from "next/navigation";
import { LoginRoleSelector } from "@/components/auth/login-role-selector";
import { AuthFooter, AuthShell } from "@/components/entry/auth-shell";
import { PasswordInput } from "@/components/entry/password-input";
import { StatusMessage } from "@/components/entry/status-message";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { loginEmailPrefill, loginErrorMessage, loginInfoMessage } from "@/lib/auth/login-messages";
import { getCurrentUser, homePathFor } from "@/lib/auth/session";

/*
  Public sign-in. One account for the whole platform; access is by entitlement
  after sign-in. Public sign-up lives at /signup. Unverified accounts are blocked
  here and offered a resend.

  Banner text lives in lib/auth/login-messages.ts. After a password is set or
  reset the routes send ?email=, which prefills the address the password
  belongs to.

  Layout: AuthShell, the approved Juice sign-in design (app/entry.css); fields
  use components/ui (app/forms.css).
*/
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{
    error?: string;
    resent?: string;
    verified?: string;
    set?: string;
    reset?: string;
    reset_sent?: string;
    email?: string;
  }>;
}) {
  // If already signed in, skip the form and route to the platform hub.
  const current = await getCurrentUser();
  if (current) redirect(homePathFor());

  const { error, resent, verified, set, reset, reset_sent, email } = await searchParams;
  const errorMessage = loginErrorMessage(error);
  const unverified = error === "unverified";
  const info = loginInfoMessage({ verified, resent, set, reset, reset_sent });
  const emailPrefill = loginEmailPrefill(email);

  return (
    <AuthShell title="Sign in" subtitle="Access ProTrack, DentalACE, and Verify with one account.">
      {info ? <StatusMessage>{info}</StatusMessage> : null}
      {errorMessage ? <StatusMessage tone="error">{errorMessage}</StatusMessage> : null}

      <form action="/api/auth/signin" method="POST">
        <FieldGroup className="gap-[18px]">
          <LoginRoleSelector />

          <Field>
            <FieldLabel htmlFor="email">Email address</FieldLabel>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="name@organization.org"
              defaultValue={emailPrefill}
              required
            />
          </Field>

          <Field>
            <div className="entry-label-row">
              <FieldLabel htmlFor="password">Password</FieldLabel>
              <Link className="entry-inline-link" href="/forgot-password">
                Forgot your password?
              </Link>
            </div>
            <PasswordInput
              id="password"
              name="password"
              autoComplete="current-password"
              placeholder="Enter your password"
              required
            />
          </Field>

          <Button type="submit" className="mt-1.5 w-full">
            Sign in
          </Button>
        </FieldGroup>
      </form>

      {unverified ? (
        <form action="/api/auth/resend-verification" method="POST" className="mt-6">
          <Field>
            <FieldLabel htmlFor="resend-email">Resend the confirmation email</FieldLabel>
            <FieldDescription id="resend-hint">
              Confirm your email to sign in. Enter it to resend the link.
            </FieldDescription>
            <div className="flex gap-2">
              <Input
                id="resend-email"
                name="email"
                type="email"
                required
                placeholder="you@example.com"
                aria-describedby="resend-hint"
              />
              <Button type="submit" variant="secondary" className="shrink-0">
                Resend
              </Button>
            </div>
          </Field>
        </form>
      ) : null}

      <AuthFooter>
        New to DentalACE One?
        <Link className="entry-footer-link" href="/signup">
          Create an account
        </Link>
      </AuthFooter>
    </AuthShell>
  );
}
