import { z } from "zod";
import type { ApiCredentialMode } from "@prisma/client";
import { UNSTORABLE } from "@/lib/api/unstorable";

/*
  Pure validation and wording for a company's API credentials. No DB, no
  server-only: unit-tested directly and shared with the panel
  (components/admin/api-access-panel.tsx). The server actions are in
  api-credentials.ts.
*/

export const API_CREDENTIAL_LABEL_MAX = 60;

export type CreateCredentialField = "label" | "mode";

export type CreateCredentialState = {
  error?: string;
  /** The field `error` is about; unset when it is about the whole form. */
  field?: CreateCredentialField;
  /** Set once, right after a create. The only place the plain secret exists. */
  created?: { label: string; clientId: string; secret: string };
};

const createSchema = z.object({
  companyId: z.guid(),
  label: z
    .string("Enter a label.")
    .trim()
    .min(1, "Enter a label.")
    .max(API_CREDENTIAL_LABEL_MAX, `Keep the label to ${API_CREDENTIAL_LABEL_MAX} characters or fewer.`)
    .refine((v) => !UNSTORABLE.test(v), "The label has a character that cannot be saved. Type it again."),
  // No default: a live credential issues real certificates, so the admin says which.
  mode: z.enum(["LIVE", "TEST"], "Choose Live or Test."),
});

export type CreateCredentialParse =
  | { ok: true; data: z.infer<typeof createSchema> }
  | { ok: false; error: string; field?: CreateCredentialField };

export function parseCreateCredentialForm(input: {
  companyId: unknown;
  label: unknown;
  mode: unknown;
}): CreateCredentialParse {
  const parsed = createSchema.safeParse(input);
  if (parsed.success) return { ok: true, data: parsed.data };
  const issue = parsed.error.issues[0];
  const field = issue.path[0];
  if (field === "label" || field === "mode") return { ok: false, error: issue.message, field };
  // The company id is a hidden input, so a bad one is not something to retype.
  return { ok: false, error: "This form could not be read. Reload the page and try again." };
}

const revokeSchema = z.object({ companyId: z.guid(), credentialId: z.guid() });

export function parseRevokeCredentialForm(input: {
  companyId: unknown;
  credentialId: unknown;
}): z.infer<typeof revokeSchema> | null {
  const parsed = revokeSchema.safeParse(input);
  return parsed.success ? parsed.data : null;
}

/** Audit-log summary line, e.g. 'Revoked live API credential "Website" for "AROMS"'. */
export function apiCredentialSummary(
  verb: "Created" | "Revoked",
  credential: { label: string; mode: ApiCredentialMode },
  companyName: string,
): string {
  return `${verb} ${credential.mode.toLowerCase()} API credential "${credential.label}" for "${companyName}"`;
}
