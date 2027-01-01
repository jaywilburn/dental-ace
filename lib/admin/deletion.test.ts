import { beforeEach, describe, expect, it, vi } from "vitest";

/*
  Which records stop an account, and the company that goes with it, from being
  deleted. What each fact then blocks is covered in deletion-rules.test.ts.
*/

const { prisma } = vi.hoisted(() => {
  const counted = () => ({ count: vi.fn() });
  return {
    prisma: {
      user: { findUnique: vi.fn() },
      adminAuditLog: counted(),
      auditBatch: counted(),
      auditSelection: counted(),
      deficiency: counted(),
      proSubscription: counted(),
      ceCertificate: counted(),
      courseApplication: counted(),
      accreditedCourse: counted(),
      issuedCertificate: counted(),
      billingTransaction: counted(),
      apiCredential: counted(),
    },
  };
});
vi.mock("@/lib/prisma", () => ({ prisma }));

import { gatherDeletionFacts } from "@/lib/admin/deletion";

const COMPANY_RECORDS = [
  "courseApplication",
  "accreditedCourse",
  "issuedCertificate",
  "billingTransaction",
  "apiCredential",
] as const;

beforeEach(() => {
  vi.resetAllMocks();
  const { user, ...counted } = prisma;
  user.findUnique.mockResolvedValue({ staffRole: "NONE", companyId: "company-1" });
  for (const model of Object.values(counted)) model.count.mockResolvedValue(0);
});

describe("gatherDeletionFacts", () => {
  it("reports no company activity when the company has no records", async () => {
    expect((await gatherDeletionFacts("user-1", "admin-1")).companyHasActivity).toBe(false);
  });

  it.each(COMPANY_RECORDS)("counts one %s as company activity", async (model) => {
    prisma[model].count.mockResolvedValue(1);
    expect((await gatherDeletionFacts("user-1", "admin-1")).companyHasActivity).toBe(true);
  });

  it("counts every API credential of the company, revoked ones included", async () => {
    await gatherDeletionFacts("user-1", "admin-1");
    expect(prisma.apiCredential.count).toHaveBeenCalledExactlyOnceWith({ where: { companyId: "company-1" } });
  });

  it("looks at no company records for an account without a company", async () => {
    prisma.user.findUnique.mockResolvedValue({ staffRole: "NONE", companyId: null });
    expect((await gatherDeletionFacts("user-1", "admin-1")).companyHasActivity).toBe(false);
    for (const model of COMPANY_RECORDS) expect(prisma[model].count).not.toHaveBeenCalled();
  });
});
