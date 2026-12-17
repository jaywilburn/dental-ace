import { Button, FormActions } from "@/components/ui/button";
import { Field, FieldGroup } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

export default async function SetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; error?: string }>;
}) {
  const { token, error } = await searchParams;

  if (!token) {
    return (
      <main className="mx-auto max-w-sm px-4 py-16 text-center">
        <h1 className="text-lg font-semibold text-slate-900">Invalid link</h1>
        <p className="mt-2 text-sm text-slate-600">This set-password link is missing its token.</p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-sm px-4 py-16">
      <h1 className="text-lg font-semibold text-slate-900">Set your password</h1>
      <p className="mt-2 text-sm text-slate-600">Choose a password for your DentalACE One account.</p>
      {error ? (
        <p className="mt-3 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      ) : null}
      <form method="post" action="/api/auth/set-password" className="mt-5">
        <input type="hidden" name="token" value={token} />
        <FieldGroup>
          <Field>
            <Input
              id="password"
              type="password"
              name="password"
              required
              minLength={10}
              placeholder="New password (min 10 chars)"
              aria-label="New password"
            />
          </Field>
        </FieldGroup>
        <FormActions divider={false}>
          <Button type="submit" className="w-full">
            Set password
          </Button>
        </FormActions>
      </form>
    </main>
  );
}
