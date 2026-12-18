import { describe, it, expect } from "vitest";
import { render } from "@react-email/components";
import CertBalanceExhaustedEmail from "@/emails/cert-balance-exhausted";
import LowCertBalanceEmail from "@/emails/low-cert-balance";

/*
  The two certificate balance emails (lib/notifications/balance-alerts.ts).
  AADB is copied on the zero-balance one, and is its only reader when the
  provider has no account holder, so that case has to say so.
*/

const EXHAUSTED = {
  companyName: "Young Surgical",
  buyCertsUrl: "https://www.dentalace.org/company/buy/certs",
  hasAccountHolder: true,
  adminUrl: "https://www.dentalace.org/admin/companies/c1",
};

describe("CertBalanceExhaustedEmail", () => {
  it("names the provider and links to buy certificates", async () => {
    const html = await render(CertBalanceExhaustedEmail(EXHAUSTED));
    expect(html).toContain("Young Surgical");
    expect(html).toContain("reached zero");
    expect(html).toContain(EXHAUSTED.buyCertsUrl);
    expect(CertBalanceExhaustedEmail.subject(EXHAUSTED)).toBe(
      "Certificate balance depleted for Young Surgical · DentalACE",
    );
  });

  it("tells AADB when no one at the provider can sign in to buy", async () => {
    const html = await render(CertBalanceExhaustedEmail({ ...EXHAUSTED, hasAccountHolder: false }));
    expect(html).toContain("has no account holder");
    expect(html).toContain(EXHAUSTED.adminUrl);
  });

  it("does not mention a missing account holder when there is one", async () => {
    const html = await render(CertBalanceExhaustedEmail(EXHAUSTED));
    expect(html).not.toContain("has no account holder");
    expect(html).not.toContain(EXHAUSTED.adminUrl);
  });

  it("uses no em dashes", async () => {
    const html = await render(CertBalanceExhaustedEmail({ ...EXHAUSTED, hasAccountHolder: false }));
    expect(html).not.toContain("—");
  });
});

describe("LowCertBalanceEmail", () => {
  const LOW = {
    companyName: "Young Surgical",
    certBalance: 25,
    threshold: 25,
    buyCertsUrl: "https://www.dentalace.org/company/buy/certs",
  };

  it("states how many certificates are left and links to buy more", async () => {
    const html = await render(LowCertBalanceEmail(LOW));
    expect(html).toContain("Young Surgical");
    expect(html).toContain(LOW.buyCertsUrl);
    expect(LowCertBalanceEmail.subject(LOW)).toBe("Certificate balance low (25 left) · DentalACE");
    expect(html).not.toContain("—");
  });
});
