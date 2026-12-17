import Link from "next/link";
import { AuthFooter, AuthShell } from "@/components/entry/auth-shell";
import { PasswordInput } from "@/components/entry/password-input";
import { StatusMessage } from "@/components/entry/status-message";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";

/*
  Layout: AuthShell, the approved Juice sign-in design (app/entry.css); fields
  use components/ui (app/forms.css). Same structure as app/login/page.tsx.
*/
export default async function SetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; error?: string }>;
}) {
  const { token, error } = await searchParams;

  if (!token) {
    return (
      <AuthShell title="Invalid link" subtitle="This set-password link is missing its token.">
        <AuthFooter>
          Already set your password?
          <Link className="entry-footer-link" href="/login">
            Sign in
          </Link>
        </AuthFooter>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Set your password" subtitle="Choose a password for your DentalACE One account.">
      {error ? <StatusMessage tone="error">{error}</StatusMessage> : null}

      <form method="post" action="/api/auth/set-password">
        <input type="hidden" name="token" value={token} />
        <FieldGroup className="gap-[18px]">
          <Field>
            <FieldLabel htmlFor="password">New password</FieldLabel>
            <PasswordInput
              id="password"
              name="password"
              required
              minLength={10}
              placeholder="New password (min 10 chars)"
            />
          </Field>

          <Button type="submit" className="mt-1.5 w-full">
            Set password
          </Button>
        </FieldGroup>
      </form>
    </AuthShell>
  );
}
