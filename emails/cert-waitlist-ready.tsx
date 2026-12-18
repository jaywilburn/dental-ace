import { Text } from "@react-email/components";
import { BrandEmail, CtaButton, emailColors } from "./_brand";

/*
  Sent to a student who joined the certificate waitlist on an attendee link
  whose provider had no certificates, once the provider's balance is back above
  zero (lib/attend/cert-waitlist.ts). The link is the same public attendee link
  they opened; they still take the quiz as usual.
*/

export type CertWaitlistReadyProps = {
  attendeeName: string;
  title: string;
  linkUrl: string;
};

const body = { margin: "0 0 14px 0", fontSize: 14, lineHeight: 1.65, color: emailColors.textMid };

export default function CertWaitlistReadyEmail(props: CertWaitlistReadyProps) {
  return (
    <BrandEmail preview={`Certificates are available for ${props.title}`} subject="Certificates are available">
      <Text style={{ margin: 0, fontSize: 14, color: emailColors.navy }}>Hi {props.attendeeName},</Text>
      <Text style={{ ...body, marginTop: 10 }}>
        You asked us to let you know when certificates for {props.title} were available. They are now. Use the button
        below to complete the course form and quiz and receive your CE certificate.
      </Text>
      <CtaButton href={props.linkUrl} label="Claim your certificate →" />
      <Text style={{ ...body, fontSize: 12 }}>
        If you have already received a certificate for this course, you can ignore this email.
      </Text>
    </BrandEmail>
  );
}

CertWaitlistReadyEmail.subject = ({ title }: Pick<CertWaitlistReadyProps, "title">): string =>
  `Certificates are available for ${title}`;
