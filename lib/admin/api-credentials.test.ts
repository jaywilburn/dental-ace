import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/*
  Creating and revoking a company's API credentials: the secret leaves the
  server once, in the create action's returned state, and a credential is
  revoked (and audited) at most once.
*/

const { requireStaff, recordAdminAction, txMock, prismaMock, redirectMock, revalidatePath } = vi.hoisted(() => {
  const txMock = {
    company: { findUnique: vi.fn() },
    apiCredential: { create: vi.fn(), updateMany: vi.fn(), findFirst: vi.fn() },
  };
  return {
    requireStaff: vi.fn(),
    recordAdminAction: vi.fn(),
    txMock,
    prismaMock: {
      $transaction: vi.fn(async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock)),
      company: { findUnique: vi.fn() },
    },
    redirectMock: vi.fn((url: string): never => {
      throw new Error(`NEXT_REDIRECT:${url}`);
    }),
    revalidatePath: vi.fn(),
  };
});

vi.mock("@/lib/auth/session", () => ({ requireStaff }));
vi.mock("@/lib/admin/audit", () => ({ recordAdminAction }));
vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("next/navigation", () => ({ redirect: redirectMock }));
vi.mock("next/cache", () => ({ revalidatePath }));

import { createApiCredential, revokeApiCredential } from "@/lib/admin/api-credentials";
import { loadCompanyRecord } from "@/lib/admin/company-record";

const COMPANY = "5425fb59-0000-4000-8000-000000000001";
const CREDENTIAL = "5425fb59-0000-4000-8000-000000000002";

function form(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

const createForm = (over: Record<string, string> = {}) =>
  form({ companyId: COMPANY, label: "AROMS website", mode: "LIVE", ...over });
const revokeForm = (over: Record<string, string> = {}) =>
  form({ companyId: COMPANY, credentialId: CREDENTIAL, ...over });

beforeEach(() => {
  vi.clearAllMocks();
  requireStaff.mockResolvedValue({ id: "admin-1" });
  txMock.company.findUnique.mockResolvedValue({ name: "AROMS" });
  txMock.apiCredential.create.mockResolvedValue({ id: CREDENTIAL });
  txMock.apiCredential.updateMany.mockResolvedValue({ count: 1 });
  txMock.apiCredential.findFirst.mockResolvedValue({
    clientId: "dace_live_abc",
    label: "AROMS website",
    mode: "LIVE",
    company: { name: "AROMS" },
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

it("both actions call requireStaff with ADMIN before reading the form", async () => {
  requireStaff.mockRejectedValue(new Error("NEXT_REDIRECT:/home"));
  const run = [(fd: FormData) => createApiCredential({}, fd), revokeApiCredential];
  for (const action of run) {
    const fd = createForm();
    const get = vi.spyOn(fd, "get");
    await expect(action(fd)).rejects.toThrow("NEXT_REDIRECT:/home");
    expect(requireStaff).toHaveBeenLastCalledWith("ADMIN");
    expect(get).not.toHaveBeenCalled();
  }
  expect(prismaMock.$transaction).not.toHaveBeenCalled();
});

describe("createApiCredential", () => {
  it("stores a hash and returns the secret only in its state", async () => {
    const state = await createApiCredential({}, createForm({ label: "  AROMS website " }));
    const { data } = txMock.apiCredential.create.mock.calls[0][0];

    expect(state).toEqual({
      created: { label: "AROMS website", clientId: data.clientId, secret: expect.stringMatching(/^dacesk_/) },
    });
    const secret = state.created!.secret;
    expect(data).toEqual({
      companyId: COMPANY,
      clientId: expect.stringMatching(/^dace_live_/),
      secretHash: createHash("sha256").update(secret).digest("hex"),
      secretLast4: secret.slice(-4),
      label: "AROMS website",
      mode: "LIVE",
      createdById: "admin-1",
    });
    expect(revalidatePath).toHaveBeenCalledWith(`/admin/companies/${COMPANY}`);
    // A redirect would have to carry the secret in the URL.
    expect(redirectMock).not.toHaveBeenCalled();
  });

  it("audits in the same transaction, and neither row contains the secret", async () => {
    const state = await createApiCredential({}, createForm({ mode: "TEST" }));
    const { secret, clientId } = state.created!;
    const stored = txMock.apiCredential.create.mock.calls[0][0];

    expect(recordAdminAction).toHaveBeenCalledTimes(1);
    expect(recordAdminAction).toHaveBeenCalledWith(txMock, {
      actorUserId: "admin-1",
      action: "API_CREDENTIAL_CREATED",
      summary: 'Created test API credential "AROMS website" for "AROMS"',
      details: {
        companyId: COMPANY,
        companyName: "AROMS",
        credentialId: CREDENTIAL,
        clientId,
        label: "AROMS website",
        mode: "TEST",
      },
    });
    expect(JSON.stringify(stored)).not.toContain(secret);
    const audit = JSON.stringify(recordAdminAction.mock.calls[0][1]);
    expect(audit).not.toContain(secret);
    expect(audit).not.toContain(stored.data.secretHash);
  });

  it("refuses a blank label, one over 60 characters and an unknown mode", async () => {
    expect(await createApiCredential({}, createForm({ label: "  " }))).toEqual({
      error: "Enter a label.",
      field: "label",
    });
    expect(await createApiCredential({}, createForm({ label: "x".repeat(61) }))).toEqual({
      error: "Keep the label to 60 characters or fewer.",
      field: "label",
    });
    expect(await createApiCredential({}, createForm({ mode: "PROD" }))).toEqual({
      error: "Choose Live or Test.",
      field: "mode",
    });
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it("refuses a malformed company id before the database, and a missing company", async () => {
    expect((await createApiCredential({}, createForm({ companyId: "nope" }))).error).toBeTruthy();
    expect(prismaMock.$transaction).not.toHaveBeenCalled();

    txMock.company.findUnique.mockResolvedValue(null);
    expect(await createApiCredential({}, createForm())).toEqual({ error: "This company no longer exists." });
    expect(txMock.apiCredential.create).not.toHaveBeenCalled();
  });

  it("returns an error, no secret, when the save fails, and logs only the error's name", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    recordAdminAction.mockRejectedValueOnce(new Error("insert failed: secret_hash=abc"));
    const state = await createApiCredential({}, createForm());
    expect(state.created).toBeUndefined();
    expect(state.error).toBeTruthy();
    expect(JSON.stringify(log.mock.calls)).not.toContain("secret_hash");
  });
});

describe("revokeApiCredential", () => {
  const OK = `NEXT_REDIRECT:/admin/companies/${COMPANY}?ok=api-revoked`;

  it("stamps revokedAt and revokedById and writes one audit row", async () => {
    await expect(revokeApiCredential(revokeForm())).rejects.toThrow(OK);
    // The guard is in the write itself, so two admins at once stamp it once.
    expect(txMock.apiCredential.updateMany).toHaveBeenCalledWith({
      where: { id: CREDENTIAL, companyId: COMPANY, revokedAt: null },
      data: { revokedAt: expect.any(Date), revokedById: "admin-1" },
    });
    expect(recordAdminAction).toHaveBeenCalledTimes(1);
    expect(recordAdminAction).toHaveBeenCalledWith(txMock, {
      actorUserId: "admin-1",
      action: "API_CREDENTIAL_REVOKED",
      summary: 'Revoked live API credential "AROMS website" for "AROMS"',
      details: {
        companyId: COMPANY,
        companyName: "AROMS",
        credentialId: CREDENTIAL,
        clientId: "dace_live_abc",
        label: "AROMS website",
        mode: "LIVE",
      },
    });
  });

  it("writes no second audit row when it was already revoked", async () => {
    txMock.apiCredential.updateMany.mockResolvedValue({ count: 0 });
    await expect(revokeApiCredential(revokeForm())).rejects.toThrow(OK);
    expect(recordAdminAction).not.toHaveBeenCalled();
  });

  it("refuses a credential of a different company", async () => {
    txMock.apiCredential.updateMany.mockResolvedValue({ count: 0 });
    txMock.apiCredential.findFirst.mockResolvedValue(null);
    await expect(revokeApiCredential(revokeForm())).rejects.toThrow(
      `NEXT_REDIRECT:/admin/companies/${COMPANY}?tab=settings&error=`,
    );
    expect(txMock.apiCredential.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: CREDENTIAL, companyId: COMPANY } }),
    );
    expect(recordAdminAction).not.toHaveBeenCalled();
  });

  it("refuses a malformed id before the database", async () => {
    await expect(revokeApiCredential(revokeForm({ credentialId: "x" }))).rejects.toThrow(
      "NEXT_REDIRECT:/admin/companies?error=",
    );
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });
});

it("the company record never selects the secret hash", async () => {
  prismaMock.company.findUnique.mockResolvedValue(null);
  await loadCompanyRecord(COMPANY);
  const { select } = prismaMock.company.findUnique.mock.calls[0][0];
  expect(select.apiCredentials.select).toMatchObject({ clientId: true, secretLast4: true });
  expect(select.apiCredentials.select).not.toHaveProperty("secretHash");
});
