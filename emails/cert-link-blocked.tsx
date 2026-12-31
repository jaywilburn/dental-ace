import { Text } from "@react-email/components";
import { BrandEmail, CtaButton, DetailGrid, emailColors } from "./_brand";

/*
  A student opened a provider's attendee link, or the provider's website asked
  for a certificate through the API, while its cert_balance was 0, so no quiz
  or certificate could be offered. Sent to the provider's
  account holders AND the AADB ops list, at most once per company per UTC day
  (lib/attend/cert-waitlist.ts, deduped in notification_log). When the provider
  has no account holder, only AADB receives it and it says so, because nobody
  at the provider can sign in to buy certificates.
*/

export type CertLinkBlockedProps = {
  companyName: string;
  kindLabel: "Course" | "Event";
  title: string;
  idNumber: string;
  hasAccountHolder: boolean;
  buyCertsUrl: string;
  adminUrl: string;
  /** Refused through the provider API: the student never opened our link. */
  viaApi?: boolean;
};

export const API_BLOCKED_COPY =
  "Your website tried to offer a certificate to a student through DentalACE, but your certificate balance is zero, so we could not issue one. Add certificates and your website can issue them again.";

const body = { margin: "0 0 14px 0", fontSize: 14, lineHeight: 1.65, color: emailColors.textMid };

export default function CertLinkBlockedEmail(props: CertLinkBlockedProps) {
  return (
    <BrandEmail
      preview={`A student could not get a certificate for ${props.title}`}
      subject="Certificates unavailable"
    >
      <Text style={{ margin: 0, fontSize: 14, color: emailColors.navy }}>Dear {props.companyName},</Text>
      <Text style={{ ...body, marginTop: 10 }}>
        {props.viaApi
          ? API_BLOCKED_COPY
          : "A student just opened your certificate link, but your certificate balance is zero, so they could not take the quiz or receive a certificate. They can leave their name and email, and we will send them the link again as soon as you add certificates."}
      </Text>
      <DetailGrid
        rows={[
          { label: props.kindLabel, value: props.title },
          { label: "ID", value: props.idNumber },
        ]}
      />
      <CtaButton href={props.buyCertsUrl} label="Buy Certificates →" />
      {props.hasAccountHolder ? null : (
        <Text style={body}>
          For AADB: {props.companyName} has no account holder, so no one there can sign in to buy certificates. Only
          AADB received this notice. Grant certificates or invite an owner from the{" "}
          <a href={props.adminUrl}>company page</a>.
        </Text>
      )}
      <Text style={{ ...body, fontSize: 12 }}>
        You will get at most one of these notices a day while the balance stays at zero.
      </Text>
    </BrandEmail>
  );
}

CertLinkBlockedEmail.subject = ({ companyName }: Pick<CertLinkBlockedProps, "companyName">): string =>
  `A student could not get a certificate from ${companyName} · DentalACE`;
