import { PasswordLinkForm } from "@/components/entry/password-link-form";

/*
  Public "set your password" page, reached from the emailed staff invite or an
  admin's re-sent link. See components/entry/password-link-form.tsx.
*/
export default async function SetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; error?: string }>;
}) {
  const { token, error } = await searchParams;
  return <PasswordLinkForm kind="set" token={token} error={error} />;
}
