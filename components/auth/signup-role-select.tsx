"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Field, FieldLabel } from "@/components/ui/field";
import { SelectField } from "@/components/ui/select-field";

/*
  Account-creation role selector (client Row 19). The user denotes their role,
  and we route to the matching flow. Every account is still created as ProTrack
  Free; the role only steers the form and the post-signup access request
  (CE Company / AADB staff are granted via approval, boards self-register).
*/
const ROUTES: Record<string, string> = {
  individual: "/signup?as=individual",
  company: "/signup?as=company",
  admin: "/signup?as=staff",
  reviewer: "/signup?as=staff",
  board: "/signup/board",
};

export function SignupRoleSelect() {
  const router = useRouter();
  const [role, setRole] = useState("");
  return (
    <Field>
      <FieldLabel htmlFor="signup-role">I&apos;m creating an account as</FieldLabel>
      <SelectField
        id="signup-role"
        value={role}
        placeholder="Select your role…"
        onValueChange={(v) => {
          setRole(v);
          const route = ROUTES[v];
          if (route) router.push(route);
        }}
        options={[
          { value: "individual", label: "Individual, track my CE (ProTrack)" },
          { value: "company", label: "DentalACE customer (CE provider)" },
          { value: "admin", label: "AADB admin" },
          { value: "reviewer", label: "AADB reviewer" },
          { value: "board", label: "State dental board" },
        ]}
        // The sign-up brand panel highlights the matching product from this.
        triggerProps={{ "data-role-select": role }}
      />
    </Field>
  );
}
