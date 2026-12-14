import { Text } from "@react-email/components";
import { BrandEmail, CtaButton, DetailGrid, emailColors } from "./_brand";

/*
  Internal ops notification to AADB (AADB_ADMIN_EMAIL): an attendee failed a
  course or event quiz on their last allowed attempt and is now locked out.
  Only AADB admins can give fresh attempts (/admin/attempts), and the attendee
  is told to email AADB, so this lets AADB act before (or without) that email.
  Never sent to the attendee or the provider.
*/

export type AttendeeLockedOutProps = {
  attendeeName: string;
  attendeeEmail: string;
  kindLabel: "Course" | "Event";
  title: string;
  idNumber: string;
  companyName: string;
  maxAttempts: number;
  adminUrl: string;
};

export default function AttendeeLockedOutEmail(props: AttendeeLockedOutProps) {
  const rows = [
    { label: "Attendee", value: props.attendeeName },
    { label: "Email", value: props.attendeeEmail },
    { label: props.kindLabel, value: `${props.title} (${props.idNumber})` },
    { label: "Provider", value: props.companyName },
  ];
  return (
    <BrandEmail
      preview={`${props.attendeeName} used all ${props.maxAttempts} attempts on ${props.idNumber}`}
      subject="Attendee locked out"
      product="suite"
    >
      <Text style={{ margin: "0 0 14px 0", fontSize: 14, lineHeight: 1.65, color: emailColors.textMid }}>
        An attendee failed the quiz {props.maxAttempts} times and can no longer claim a certificate. They have been
        told to email AADB if they need another attempt. You can give them fresh attempts from the admin Attempts page.
      </Text>
      <DetailGrid rows={rows} />
      <CtaButton href={props.adminUrl} label="Open Attempts" />
    </BrandEmail>
  );
}

AttendeeLockedOutEmail.subject = ({ idNumber }: { idNumber: string }): string =>
  `Attendee locked out: ${idNumber}`;
