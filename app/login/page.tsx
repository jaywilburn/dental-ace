import Link from "next/link";
import { redirect } from "next/navigation";
import { BrandMark } from "@/components/brand-mark";
import { LoginRoleSelector } from "@/components/auth/login-role-selector";
import { Button, FormActions } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { getCurrentUser, homePathFor } from "@/lib/auth/session";

/*
  Public sign-in. One account for the whole platform; access is by entitlement
  after sign-in. Public sign-up lives at /signup. Unverified accounts are blocked
  here and offered a resend.

  Visuals mirror the v3 mockup: centered card on navy, gold accent. Fields use
  components/ui in the dark tone (data-tone="dark", app/forms.css).
*/
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{
    error?: string;
    resent?: string;
    verified?: string;
    reset?: string;
    reset_sent?: string;
  }>;
}) {
  // If already signed in, skip the form and route to the platform hub.
  const current = await getCurrentUser();
  if (current) redirect(homePathFor());

  const { error, resent, verified, reset, reset_sent } = await searchParams;
  const errorMessage = errorMessageFor(error);
  const unverified = error === "unverified";
  const info = verified
    ? "Your email is confirmed. Please sign in."
    : resent
      ? "Verification email sent. Check your inbox."
      : reset
        ? "Your password has been reset. Please sign in."
        : reset_sent
          ? "If that email is registered, we've sent a password reset link."
          : null;

  return (
    <main className="flex min-h-dvh items-center justify-center bg-navy p-8">
      <div className="w-full max-w-[380px]">
        <form
          action="/api/auth/signin"
          method="POST"
          data-tone="dark"
          className="rounded-xl border border-white/10 bg-white/[0.05] p-7"
        >
          <div className="flex flex-col items-center gap-1">
            <BrandMark size="lg" />
            <p className="text-center text-xs text-white/35">
              AADB Accredited Continuing Education Program
            </p>
          </div>

          <FieldGroup className="mt-6">
            <LoginRoleSelector />

            <Field>
              <FieldLabel htmlFor="email">Email address</FieldLabel>
              <Input id="email" name="email" type="email" autoComplete="email" required />
            </Field>

            <Field>
              <FieldLabel htmlFor="password">Password</FieldLabel>
              <Input id="password" name="password" type="password" autoComplete="current-password" required />
              <div className="text-right">
                <Link className="text-[10px] text-white/50 transition hover:text-ace-light" href="/forgot-password">
                  Forgot your password?
                </Link>
              </div>
            </Field>

            {info ? (
              <p role="status" className="rounded-md bg-green-500/15 px-3 py-2 text-[11px] text-green-300">
                {info}
              </p>
            ) : null}
            {errorMessage ? (
              <p role="alert" className="rounded-md bg-red/20 px-3 py-2 text-[11px] text-red-bg">
                {errorMessage}
              </p>
            ) : null}
          </FieldGroup>

          <FormActions divider={false}>
            <Button type="submit" className="w-full">
              Sign in
            </Button>
          </FormActions>

          <p className="mt-4 text-center text-[10px] text-white/70">
            New to DentalACE One?{" "}
            <Link className="text-ace-light" href="/signup">
              Create an account
            </Link>
          </p>
        </form>

        {unverified ? (
          <form
            action="/api/auth/resend-verification"
            method="POST"
            data-tone="dark"
            className="mt-3 rounded-xl border border-white/10 bg-white/[0.05] p-4"
          >
            <Field>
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
                  aria-label="Email address"
                  aria-describedby="resend-hint"
                />
                <Button type="submit" className="shrink-0">
                  Resend
                </Button>
              </div>
            </Field>
          </form>
        ) : null}
      </div>
    </main>
  );
}

function errorMessageFor(error: string | undefined): string | null {
  switch (error) {
    case "missing":
      return "Email and password are required.";
    case "invalid":
      return "Invalid email or password.";
    case "unverified":
      return "Please confirm your email address before signing in.";
    case "suspended":
      return "This account has been suspended. Contact an administrator.";
    case "verification":
      return "That verification link is invalid or expired. Resend it below.";
    case "noaccount":
      return "No account found. Try creating one.";
    case "forbidden":
      return "You don't have access to that area.";
    default:
      return null;
  }
}
