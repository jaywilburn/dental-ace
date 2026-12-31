import { describe, it, expect } from "vitest";
import {
  API_CREDENTIAL_LABEL_MAX,
  apiCredentialSummary,
  parseCreateCredentialForm,
  parseRevokeCredentialForm,
} from "@/lib/admin/api-credential-rules";

const COMPANY = "5425fb59-0000-4000-8000-000000000001";
const CREDENTIAL = "5425fb59-0000-4000-8000-000000000002";

describe("parseCreateCredentialForm", () => {
  it("trims the label and accepts both modes", () => {
    for (const mode of ["LIVE", "TEST"] as const) {
      expect(parseCreateCredentialForm({ companyId: COMPANY, label: "  AROMS website ", mode })).toEqual({
        ok: true,
        data: { companyId: COMPANY, label: "AROMS website", mode },
      });
    }
  });

  it("names the label when it is blank, too long or unstorable", () => {
    for (const label of ["", "   ", null, "x".repeat(API_CREDENTIAL_LABEL_MAX + 1), "a\u0000b"]) {
      const parsed = parseCreateCredentialForm({ companyId: COMPANY, label, mode: "LIVE" });
      expect(parsed).toMatchObject({ ok: false, field: "label" });
    }
    expect(
      parseCreateCredentialForm({ companyId: COMPANY, label: "x".repeat(API_CREDENTIAL_LABEL_MAX), mode: "LIVE" }).ok,
    ).toBe(true);
  });

  it("never picks a mode for the admin", () => {
    for (const mode of [null, "", "live", "PROD"]) {
      expect(parseCreateCredentialForm({ companyId: COMPANY, label: "Website", mode })).toEqual({
        ok: false,
        field: "mode",
        error: "Choose Live or Test.",
      });
    }
  });

  it("blames no field for a malformed company id", () => {
    const parsed = parseCreateCredentialForm({ companyId: "nope", label: "", mode: null });
    expect(parsed.ok).toBe(false);
    expect(parsed).not.toHaveProperty("field");
  });
});

describe("parseRevokeCredentialForm", () => {
  it("needs two well-formed ids", () => {
    expect(parseRevokeCredentialForm({ companyId: COMPANY, credentialId: CREDENTIAL })).toEqual({
      companyId: COMPANY,
      credentialId: CREDENTIAL,
    });
    expect(parseRevokeCredentialForm({ companyId: COMPANY, credentialId: "x" })).toBeNull();
    expect(parseRevokeCredentialForm({ companyId: null, credentialId: CREDENTIAL })).toBeNull();
  });
});

describe("apiCredentialSummary", () => {
  it("names the mode, the credential and the company", () => {
    expect(apiCredentialSummary("Created", { label: "AROMS website", mode: "LIVE" }, "AROMS")).toBe(
      'Created live API credential "AROMS website" for "AROMS"',
    );
    expect(apiCredentialSummary("Revoked", { label: "Dev", mode: "TEST" }, "AROMS")).toBe(
      'Revoked test API credential "Dev" for "AROMS"',
    );
  });
});
