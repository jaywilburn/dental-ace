import Link from "next/link";
import { AuthFooter, AuthShell } from "@/components/entry/auth-shell";
import { StatusMessage } from "@/components/entry/status-message";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

/*
  Public "forgot password" request page. Collects an email and posts to
  /api/auth/request-password-reset, which always responds neutrally (no account
  enumeration).

  Layout: AuthShell, the approved Juice sign-in design (app/entry.css); fields
  use components/ui (app/forms.css). Same structure as app/login/page.tsx.
*/
export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;

  return (
    <AuthShell
      title="Reset your password"
      subtitle="Enter the email address for your DentalACE One account and we will send you a link to reset your password."
    >
      {error ? <StatusMessage tone="error">{error}</StatusMessage> : null}

      <form method="post" action="/api/auth/request-password-reset">
        <FieldGroup className="gap-[18px]">
          <Field>
            <FieldLabel htmlFor="email">Email address</FieldLabel>
            <Input
              id="email"
              type="email"
              name="email"
              required
              autoComplete="email"
              placeholder="you@example.com"
            />
          </Field>

          <Button type="submit" className="mt-1.5 w-full">
            Send reset link
          </Button>
        </FieldGroup>
      </form>

      <AuthFooter>
        <Link className="entry-footer-link" href="/login">
          Back to sign in
        </Link>
      </AuthFooter>
    </AuthShell>
  );
}
