import Link from "next/link";
import { AuthFooter, AuthShell } from "@/components/entry/auth-shell";
import { PasswordInput } from "@/components/entry/password-input";
import { StatusMessage } from "@/components/entry/status-message";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";

/*
  Public "set a new password" page, reached from the emailed reset link. Reads
  the signed token from ?token= and posts it with the new password to
  /api/auth/reset-password. Mirrors its sibling /set-password page.

  Layout: AuthShell, the approved Juice sign-in design (app/entry.css); fields
  use components/ui (app/forms.css). Same structure as app/login/page.tsx.
*/
export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; error?: string }>;
}) {
  const { token, error } = await searchParams;

  if (!token) {
    return (
      <AuthShell title="Invalid link" subtitle="This password reset link is missing its token.">
        <AuthFooter>
          Need a working link?
          <Link className="entry-footer-link" href="/forgot-password">
            Request a new link
          </Link>
        </AuthFooter>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Reset your password" subtitle="Choose a new password for your DentalACE One account.">
      {error ? <StatusMessage tone="error">{error}</StatusMessage> : null}

      <form method="post" action="/api/auth/reset-password">
        <input type="hidden" name="token" value={token} />
        <FieldGroup className="gap-[18px]">
          <Field>
            <FieldLabel htmlFor="password">New password</FieldLabel>
            <PasswordInput
              id="password"
              name="password"
              required
              minLength={10}
              autoComplete="new-password"
              placeholder="New password (min 10 chars)"
            />
          </Field>

          <Button type="submit" className="mt-1.5 w-full">
            Reset password
          </Button>
        </FieldGroup>
      </form>
    </AuthShell>
  );
}
