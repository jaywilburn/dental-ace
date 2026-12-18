import { PasswordLinkForm } from "@/components/entry/password-link-form";

/*
  Public "reset your password" page, reached from the emailed forgot-password
  link. See components/entry/password-link-form.tsx.
*/
export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; error?: string }>;
}) {
  const { token, error } = await searchParams;
  return <PasswordLinkForm kind="reset" token={token} error={error} />;
}
