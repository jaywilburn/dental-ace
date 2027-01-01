"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { AdminAuditAction } from "@prisma/client";
import { requireStaff } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { recordAdminAction } from "@/lib/admin/audit";
import {
  apiCredentialSummary,
  parseCreateCredentialForm,
  parseRevokeCredentialForm,
  type CreateCredentialState,
} from "@/lib/admin/api-credential-rules";
import { generateCredential } from "@/lib/api/credential-secret";
import { logFailure } from "@/lib/api/log-failure";

/*
  An admin creates and revokes a company's credentials for the provider
  certificate API. Each write shares a transaction with its audit row.

  The plain secret exists only in the state createApiCredential returns, so that
  action never redirects: a ?ok= URL would put the secret in browser history and
  request logs. Only its hash is stored, and the audit row holds neither.
*/

export async function createApiCredential(
  _prev: CreateCredentialState,
  formData: FormData,
): Promise<CreateCredentialState> {
  const admin = await requireStaff("ADMIN");
  const parsed = parseCreateCredentialForm({
    companyId: formData.get("companyId"),
    label: formData.get("label"),
    mode: formData.get("mode"),
  });
  if (!parsed.ok) return { error: parsed.error, field: parsed.field };
  const { companyId, label, mode } = parsed.data;
  const { secret, ...stored } = generateCredential(mode);

  let saved: boolean;
  try {
    saved = await prisma.$transaction(async (tx) => {
      const company = await tx.company.findUnique({ where: { id: companyId }, select: { name: true } });
      if (!company) return false;
      const credential = await tx.apiCredential.create({
        data: { companyId, label, mode, createdById: admin.id, ...stored },
        select: { id: true },
      });
      await recordAdminAction(tx, {
        actorUserId: admin.id,
        action: AdminAuditAction.API_CREDENTIAL_CREATED,
        summary: apiCredentialSummary("Created", { label, mode }, company.name),
        details: {
          companyId,
          // companyName is the shared key the audit log links a company by.
          companyName: company.name,
          credentialId: credential.id,
          clientId: stored.clientId,
          label,
          mode,
        },
      });
      return true;
    });
  } catch (err) {
    // Caught, not rethrown: a Prisma message can quote the row, hash included.
    logFailure("[api-credentials] create failed", err);
    return { error: "The credential could not be created. Try again." };
  }
  if (!saved) return { error: "This company no longer exists." };

  revalidatePath(`/admin/companies/${companyId}`);
  return { created: { label, clientId: stored.clientId, secret } };
}

export async function revokeApiCredential(formData: FormData): Promise<void> {
  const admin = await requireStaff("ADMIN");
  const parsed = parseRevokeCredentialForm({
    companyId: formData.get("companyId"),
    credentialId: formData.get("credentialId"),
  });
  if (!parsed) {
    redirect(`/admin/companies?error=${encodeURIComponent("Invalid revoke request.")}`);
  }
  const { companyId, credentialId } = parsed;

  const found = await prisma.$transaction(async (tx) => {
    // The guard is in the write, so of two admins at once only one stamps it
    // (and audits it). The other lands on the same "revoked" message.
    const { count } = await tx.apiCredential.updateMany({
      where: { id: credentialId, companyId, revokedAt: null },
      data: { revokedAt: new Date(), revokedById: admin.id },
    });
    const credential = await tx.apiCredential.findFirst({
      where: { id: credentialId, companyId },
      select: { clientId: true, label: true, mode: true, company: { select: { name: true } } },
    });
    if (!credential) return false;
    if (count === 0) return true;

    const { clientId, label, mode, company } = credential;
    await recordAdminAction(tx, {
      actorUserId: admin.id,
      action: AdminAuditAction.API_CREDENTIAL_REVOKED,
      summary: apiCredentialSummary("Revoked", { label, mode }, company.name),
      details: { companyId, companyName: company.name, credentialId, clientId, label, mode },
    });
    return true;
  });
  if (!found) {
    redirect(`/admin/companies/${companyId}?tab=settings&error=${encodeURIComponent("Credential not found.")}`);
  }

  revalidatePath(`/admin/companies/${companyId}`);
  redirect(`/admin/companies/${companyId}?ok=api-revoked`);
}
