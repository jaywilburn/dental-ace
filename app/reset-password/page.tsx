import { Button, FormActions } from "@/components/ui/button";
import { Field, FieldGroup } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

/*
  Public "set a new password" page, reached from the emailed reset link. Reads
  the signed token from ?token= and posts it with the new password to
  /api/auth/reset-password. Mirrors its sibling /set-password page; the field
  uses components/ui (app/forms.css).
*/
export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; error?: string }>;
}) {
  const { token, error } = await searchParams;

  if (!token) {
    return (
      <main className="mx-auto max-w-sm px-4 py-16 text-center">
        <h1 className="text-lg font-semibold text-slate-900">Invalid link</h1>
        <p className="mt-2 text-sm text-slate-600">This password reset link is missing its token.</p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-sm px-4 py-16">
      <h1 className="text-lg font-semibold text-slate-900">Reset your password</h1>
      <p className="mt-2 text-sm text-slate-600">Choose a new password for your DentalACE One account.</p>
      {error ? (
        <p className="mt-3 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      ) : null}
      <form method="post" action="/api/auth/reset-password" className="mt-5">
        <input type="hidden" name="token" value={token} />
        <FieldGroup>
          <Field>
            <Input
              id="password"
              type="password"
              name="password"
              required
              minLength={10}
              autoComplete="new-password"
              placeholder="New password (min 10 chars)"
              aria-label="New password"
            />
          </Field>
        </FieldGroup>
        <FormActions divider={false}>
          <Button type="submit" className="w-full">
            Reset password
          </Button>
        </FormActions>
      </form>
    </main>
  );
}
