import { Text } from "@react-email/components";
import { BrandEmail, DetailGrid, CtaButton, emailColors } from "./_brand";

/*
  Certificate-issued email sent to the attendee. The cert PDF is attached at
  send time by lib/email/send.ts; this template refers to it. Send-only —
  there is no in-app email preview tab.
*/

export type CertificateIssuedProps = {
  attendeeName: string;
  courseTitle: string;
  courseIdNumber: string;
  certificateId: string;
  ceHours: number;
  completedAt: string;
  /** Our course page. Left out for a certificate issued through a provider's own website. */
  verifyUrl?: string;
  claimUrl: string;
  /** Corrected certificate: tells the attendee earlier copies are superseded. */
  replacesPrevious?: boolean;
  /** Regenerated and sent again (lib/certificates/regenerate.ts), possibly months after the course. */
  resent?: boolean;
  /** The name or license details were corrected (lib/certificates/correct.ts). */
  corrected?: boolean;
};

export default function CertificateIssuedEmail({
  attendeeName,
  courseTitle,
  courseIdNumber,
  certificateId,
  ceHours,
  completedAt,
  verifyUrl,
  claimUrl,
  replacesPrevious,
  resent,
  corrected,
}: CertificateIssuedProps) {
  return (
    <BrandEmail
      preview={`Your certificate for ${courseTitle}`}
      subject="Your CE Certificate"
    >
      <Text style={{ margin: 0, fontSize: 14, color: emailColors.navy }}>
        Congratulations {attendeeName},
      </Text>
      <Text
        style={{
          margin: "10px 0 14px 0",
          fontSize: 14,
          lineHeight: 1.65,
          color: emailColors.textMid,
        }}
      >
        You passed the course quiz and earned your continuing-education
        certificate. Your certificate PDF is attached to this email.
      </Text>
      {resent ? (
        <Text
          style={{
            margin: "0 0 14px 0",
            fontSize: 14,
            lineHeight: 1.65,
            color: emailColors.textMid,
          }}
        >
          This is a copy of your certificate, sent again so you have it on file.
        </Text>
      ) : null}
      {corrected ? (
        <Text
          style={{
            margin: "0 0 14px 0",
            fontSize: 14,
            lineHeight: 1.65,
            color: emailColors.textMid,
          }}
        >
          This is a corrected certificate. It replaces the copy we sent you
          before. Please discard the earlier one.
        </Text>
      ) : null}
      {replacesPrevious ? (
        <Text
          style={{
            margin: "0 0 14px 0",
            fontSize: 14,
            lineHeight: 1.65,
            color: emailColors.textMid,
          }}
        >
          This certificate replaces any certificate previously issued to you for
          this event. It lists every session you completed. Please discard the
          earlier copies.
        </Text>
      ) : null}
      <DetailGrid
        rows={[
          { label: "Course Title", value: courseTitle },
          { label: "CE Hours", value: `${ceHours.toFixed(1)} hours` },
          { label: "Completed", value: completedAt },
          { label: "Course ID", value: courseIdNumber },
          { label: "Certificate ID", value: certificateId },
        ]}
      />
      <CtaButton href={claimUrl} label="Add this certificate to ProTrack" />
      <Text
        style={{
          margin: "14px 0 0 0",
          fontSize: 13,
          lineHeight: 1.6,
          color: emailColors.textMid,
        }}
      >
        ProTrack is a free CE tracker. Use the button above to add this
        certificate to your ProTrack record; a free account is created for you if
        you do not have one yet, so you always have a board-ready summary of your
        continuing education.
      </Text>
      {verifyUrl ? <CtaButton href={verifyUrl} label="View course details →" /> : null}
    </BrandEmail>
  );
}

CertificateIssuedEmail.subject = ({ courseTitle, corrected }: CertificateIssuedProps) =>
  `Your ${corrected ? "corrected " : ""}CE Certificate: ${courseTitle} · DentalACE`;
