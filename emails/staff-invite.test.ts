import { describe, expect, it } from "vitest";
import { render } from "@react-email/components";
import StaffInviteEmail from "@/emails/staff-invite";

/*
  The invite never said which email address to sign in with, and a re-sent link
  to an existing reviewer still read "an administrator created an account for
  you". A reviewer whose account was created under one address and moved to
  another had no way to know which one to type.
*/

const base = {
  firstName: "Frank",
  roleLabel: "Reviewer",
  email: "frank@example.com",
  setPasswordUrl: "https://www.dentalace.org/set-password?token=abc",
};

describe("StaffInviteEmail", () => {
  it("names the email address to sign in with", async () => {
    const html = await render(StaffInviteEmail({ ...base, kind: "invite" }));
    expect(html).toContain("frank@example.com");
    expect(html).toMatch(/sign in with/i);
    expect(html).toContain(base.setPasswordUrl);
  });

  it("tells a new account that it was created", async () => {
    const text = await render(StaffInviteEmail({ ...base, kind: "invite" }), { plainText: true });
    expect(text).toMatch(/created a DentalACE Reviewer account for you/);
  });

  it("does not tell an existing account that it was just created", async () => {
    const text = await render(StaffInviteEmail({ ...base, kind: "resend" }), { plainText: true });
    expect(text).not.toMatch(/created/i);
    expect(text).toMatch(/set a new password/i);
    expect(text).toContain("frank@example.com");
  });

  it("does not repeat the word account for a non-staff account", async () => {
    const text = await render(StaffInviteEmail({ ...base, roleLabel: "account", kind: "resend" }), {
      plainText: true,
    });
    expect(text).not.toMatch(/account account/i);
  });

  it("calls a platform account a DentalACE One account", async () => {
    const text = await render(StaffInviteEmail({ ...base, roleLabel: "account", kind: "resend" }), {
      plainText: true,
    });
    expect(text).toMatch(/your DentalACE One account/);
  });

  it("uses a subject that matches the kind", () => {
    expect(StaffInviteEmail.subject("invite")).toBe("Your DentalACE staff account · Set your password");
    expect(StaffInviteEmail.subject("resend")).toBe("Your DentalACE One account · Set a new password");
  });

  it("contains no em dashes", async () => {
    for (const kind of ["invite", "resend"] as const) {
      const text = await render(StaffInviteEmail({ ...base, kind }), { plainText: true });
      expect(text).not.toContain("—");
    }
  });
});
