"use client";

import Link from "next/link";
import { useState } from "react";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { SelectField } from "@/components/ui/select-field";

/*
  Login "I'm signing in as…" selector. Sign-in is unified: the account's
  entitlements decide where it lands after auth (see lib/auth/session
  landingPathFor), so this dropdown does NOT change authentication and is not
  posted with the form. It gives each role an explicit spot on the login page
  and shows role-appropriate verbiage + the right "create account" path.

  NOTE (client, Row 10): reviewer verbiage below is a first pass — confirm the
  exact wording AADB wants for the reviewer sign-in note.
*/

type RoleKey = "individual" | "company" | "reviewer" | "admin" | "board";

const ROLES: { value: RoleKey; label: string }[] = [
  { value: "individual", label: "Individual (ProTrack)" },
  { value: "company", label: "CE Company (DentalACE)" },
  { value: "reviewer", label: "AADB Reviewer" },
  { value: "admin", label: "AADB Admin" },
  { value: "board", label: "State / Provincial Dental Board" },
];

function Hint({ role }: { role: RoleKey }) {
  switch (role) {
    case "company":
      return (
        <>
          Manage course accreditation, credits, and certificates. New provider?{" "}
          <Link className="font-medium text-navy underline decoration-ace underline-offset-2" href="/signup?as=company">
            Create a company account
          </Link>
          , then request CE Company access.
        </>
      );
    case "reviewer":
      return (
        <>
          AADB reviewers sign in here to review and approve course applications.
          Reviewer access is provisioned by an AADB administrator; create an
          account and request access from your Home screen.
        </>
      );
    case "admin":
      return (
        <>
          AADB administrators sign in here to manage the platform, queues, and
          access requests. Admin access is provisioned by AADB.
        </>
      );
    case "board":
      return (
        <>
          State and provincial dental boards run license audits with Verify. New
          board?{" "}
          <Link className="font-medium text-navy underline decoration-ace underline-offset-2" href="/signup/board">
            Register your board
          </Link>
          .
        </>
      );
    default:
      return <>Sign in to track your continuing-education credits with ProTrack.</>;
  }
}

export function LoginRoleSelector() {
  const [role, setRole] = useState<RoleKey>("individual");
  return (
    <Field>
      <FieldLabel htmlFor="role-hint">I&apos;m signing in as</FieldLabel>
      <SelectField
        id="role-hint"
        value={role}
        onValueChange={(v) => setRole(v as RoleKey)}
        options={ROLES.map((r) => ({ value: r.value, label: r.label }))}
        // The sign-in brand panel highlights the matching product from this.
        triggerProps={{ "data-role-select": role }}
        aria-describedby="role-hint-description"
      />
      <FieldDescription id="role-hint-description" className="leading-relaxed">
        <Hint role={role} />
      </FieldDescription>
    </Field>
  );
}
