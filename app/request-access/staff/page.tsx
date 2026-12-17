import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthFooter, AuthShell } from "@/components/entry/auth-shell";
import { StatusMessage } from "@/components/entry/status-message";
import { Button, ButtonLink } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select-field";
import { requireUser } from "@/lib/auth/session";
import { pendingKindsFor } from "@/lib/auth/access-requests";
import { requestStaffAccess } from "./actions";

/*
  Self-serve AADB staff access request at /request-access/staff.

  Sits outside any portal layout so requireUser() is the only gate.
  Submitting creates a PENDING REVIEWER or ADMIN AccessRequest; an AADB
  admin approves or denies it from /admin/access-requests.

  Three states:
    1. User already has staff access → redirect /home (nothing to request).
    2. User has a PENDING REVIEWER or ADMIN request → "under review" panel.
    3. Otherwise → the request form.

  Layout: AuthShell, the approved Juice sign-in design (app/entry.css); fields
  use components/ui (app/forms.css). Same structure as app/login/page.tsx.
*/

export default async function StaffRequestPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const user = await requireUser();

  // State 1: already has staff access.
  if (user.staffRole === "REVIEWER" || user.staffRole === "ADMIN") {
    redirect("/home");
  }

  const pending = await pendingKindsFor(user.id);
  const { error } = await searchParams;

  // State 2: pending REVIEWER or ADMIN request already exists.
  if (pending.has("REVIEWER") || pending.has("ADMIN")) {
    return (
      <AuthShell
        platform="dentalace"
        title="Request under review"
        subtitle="Your AADB staff access request is under review. We will email you when it is decided."
      >
        <ButtonLink href="/home" variant="primary" className="w-full">
          Go to home
        </ButtonLink>
      </AuthShell>
    );
  }

  // State 3: show the request form.
  return (
    <AuthShell
      platform="dentalace"
      title="Request AADB staff access"
      subtitle="Submit a request for Reviewer or Admin access. An AADB administrator will review and email you when a decision is made."
    >
      {error ? (
        <StatusMessage tone="error">
          <span className="font-semibold">Your request could not be submitted.</span> {error}
        </StatusMessage>
      ) : null}

      <form action={requestStaffAccess}>
        <FieldGroup className="gap-[18px]">
          <Field>
            <FieldLabel htmlFor="kind" required>
              Access type
            </FieldLabel>
            <SelectField
              id="kind"
              name="kind"
              defaultValue="REVIEWER"
              required
              options={[
                { value: "REVIEWER", label: "AADB Reviewer" },
                { value: "ADMIN", label: "AADB Admin" },
              ]}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="note">Why do you need this access? (optional)</FieldLabel>
            <Textarea
              id="note"
              name="note"
              maxLength={500}
              placeholder="Briefly describe your role and why you need access."
            />
          </Field>

          <Button type="submit" className="mt-1.5 w-full">
            Request access
          </Button>
        </FieldGroup>
      </form>

      <AuthFooter>
        <Link className="entry-footer-link" href="/home">
          Back to home
        </Link>
      </AuthFooter>
    </AuthShell>
  );
}
