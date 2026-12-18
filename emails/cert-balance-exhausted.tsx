import { Text } from "@react-email/components";
import { BrandEmail, CtaButton, emailColors } from "./_brand";

/*
  Cert-balance-exhausted alert (lib/notifications/balance-alerts.ts). Sent to
  the company's account holders AND the AADB ops list once, the moment the last
  certificate is issued, then to the account holders alone every 7 days from
  the daily cron while the balance stays at zero. When the provider has no
  account holder, only AADB receives that first email and it says so, because
  nobody at the provider can sign in to buy.
*/

export type CertBalanceExhaustedProps = {
  companyName: string;
  buyCertsUrl: string;
  hasAccountHolder: boolean;
  adminUrl: string;
};

export default function CertBalanceExhaustedEmail({
  companyName,
  buyCertsUrl,
  hasAccountHolder,
  adminUrl,
}: CertBalanceExhaustedProps) {
  return (
    <BrandEmail
      preview="Certificate balance depleted"
      subject="Certificate balance depleted"
    >
      <Text style={{ margin: 0, fontSize: 14, color: emailColors.navy }}>
        Dear {companyName},
      </Text>
      <Text style={{ margin: "10px 0 14px 0", fontSize: 14, lineHeight: 1.65, color: emailColors.textMid }}>
        Your certificate balance has reached zero. Attendees can no longer claim
        certificates for your accredited courses until you add more. Purchase a
        certificate bundle to resume issuing right away.
      </Text>
      <CtaButton href={buyCertsUrl} label="Buy Certificates →" />
      {hasAccountHolder ? null : (
        <Text style={{ margin: "0 0 14px 0", fontSize: 14, lineHeight: 1.65, color: emailColors.textMid }}>
          For AADB: {companyName} has no account holder, so no one there can sign in to buy certificates. Only AADB
          received this notice. Grant certificates or invite an owner from the <a href={adminUrl}>company page</a>.
        </Text>
      )}
    </BrandEmail>
  );
}

CertBalanceExhaustedEmail.subject = ({ companyName }: Pick<CertBalanceExhaustedProps, "companyName">) =>
  `Certificate balance depleted for ${companyName} · DentalACE`;
