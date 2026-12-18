import Link from "next/link";
import { AuthFooter, AuthShell } from "@/components/entry/auth-shell";
import { PasswordInput } from "@/components/entry/password-input";
import { StatusMessage } from "@/components/entry/status-message";
import { Button, ButtonLink } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { resolvePasswordLink } from "@/lib/auth/password-link";

/*
  The body shared by /set-password (admin invite, 24h link) and /reset-password
  (forgot password, 1h link). Both read a signed token from ?token= and post it
  with the new password.

  The link is checked when the page loads, so an expired one says so before the
  person types anything. A good link shows the account's email in a read-only
  field named "username": it tells the person which address to sign in with,
  and it is what a password manager needs to save the new password against the
  right login (a lone password field gives it nothing to attach to, so it keeps
  offering the old one). The routes ignore that field; the token alone decides
  whose password changes.

  Layout: AuthShell, the approved Juice sign-in design (app/entry.css); fields
  use components/ui (app/forms.css). Same structure as app/login/page.tsx.
*/

const COPY = {
  set: {
    action: "/api/auth/set-password",
    title: "Set your password",
    subtitle: "Choose a password for your DentalACE One account.",
    submit: "Set password",
  },
  reset: {
    action: "/api/auth/reset-password",
    title: "Reset your password",
    subtitle: "Choose a new password for your DentalACE One account.",
    submit: "Reset password",
  },
} as const;

export async function PasswordLinkForm({
  kind,
  token,
  error,
}: {
  kind: "set" | "reset";
  token: string | undefined;
  error: string | undefined;
}) {
  const link = token ? await resolvePasswordLink(kind, token) : null;

  if (!token || !link) {
    return (
      <AuthShell
        title="This link is no longer valid"
        subtitle="It may have expired, or part of it may be missing. If you have already set a password, sign in. Otherwise we can email you a new link."
      >
        <ButtonLink href="/login" className="w-full">
          Sign in
        </ButtonLink>
        <AuthFooter>
          Need a working link?
          <Link className="entry-footer-link" href="/forgot-password">
            Email me a new one
          </Link>
        </AuthFooter>
      </AuthShell>
    );
  }

  const copy = COPY[kind];

  return (
    <AuthShell title={copy.title} subtitle={copy.subtitle}>
      {error ? <StatusMessage tone="error">{error}</StatusMessage> : null}

      <form method="post" action={copy.action}>
        <input type="hidden" name="token" value={token} />
        <FieldGroup className="gap-[18px]">
          {link.email ? (
            <Field>
              <FieldLabel htmlFor="username">Account email</FieldLabel>
              <Input
                id="username"
                name="username"
                type="email"
                autoComplete="username"
                value={link.email}
                readOnly
                aria-describedby="username-hint"
              />
              <FieldDescription id="username-hint">You will sign in with this email address.</FieldDescription>
            </Field>
          ) : null}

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
            {copy.submit}
          </Button>
        </FieldGroup>
      </form>
    </AuthShell>
  );
}
