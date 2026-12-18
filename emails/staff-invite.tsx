import { Text } from "@react-email/components";
import { BrandEmail, CtaButton, emailColors } from "./_brand";

/*
  The set-password email. Two cases share it:
    invite: an admin just created the account.
    resend: an admin sent a fresh link to an account that already exists.

  Both name the address to sign in with. An account can be created under one
  address and moved to another, and nothing else tells the person which one
  the password belongs to.
*/

export type StaffInviteKind = "invite" | "resend";

export type StaffInviteProps = {
  firstName: string;
  /** "Reviewer", "Admin", or "account" for an account with no staff role. */
  roleLabel: string;
  /** The address this account signs in with. */
  email: string;
  setPasswordUrl: string;
  kind: StaffInviteKind;
};

export default function StaffInviteEmail({ firstName, roleLabel, email, setPasswordUrl, kind }: StaffInviteProps) {
  // A reviewer or admin works in DentalACE (accreditation); an account with
  // no staff role is simply an account on the platform, DentalACE One.
  const account = roleLabel === "account" ? "DentalACE One account" : `DentalACE ${roleLabel} account`;
  const body = { margin: "10px 0 14px 0", fontSize: 14, lineHeight: 1.65, color: emailColors.textMid };

  return (
    <BrandEmail
      preview={
        kind === "invite" ? "Set up your DentalACE staff account" : "Set a new password for your DentalACE One account"
      }
      subject={kind === "invite" ? "Your DentalACE staff account" : "Your DentalACE One account"}
      product="suite"
    >
      <Text style={{ margin: 0, fontSize: 14, color: emailColors.navy }}>Hello {firstName},</Text>
      {kind === "invite" ? (
        <Text style={body}>
          An administrator created a {account} for you. Set your password to sign in. This link expires in 24 hours.
        </Text>
      ) : (
        <Text style={body}>
          An administrator sent you this link to set a new password for your {account}. It replaces any password
          you set before. This link expires in 24 hours.
        </Text>
      )}
      <Text style={body}>
        You will sign in with this email address: <strong style={{ color: emailColors.navy }}>{email}</strong>
      </Text>
      <CtaButton href={setPasswordUrl} label={kind === "invite" ? "Set your password →" : "Set a new password →"} />
      {kind === "resend" ? (
        <Text style={{ ...body, margin: "14px 0 0 0", fontSize: 13 }}>
          If your browser fills in a saved password when you sign in, replace it with the new one.
        </Text>
      ) : null}
    </BrandEmail>
  );
}

StaffInviteEmail.subject = (kind: StaffInviteKind = "invite") =>
  kind === "invite"
    ? "Your DentalACE staff account · Set your password"
    : "Your DentalACE One account · Set a new password";
