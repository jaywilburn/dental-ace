import "server-only";
import { sendEmail } from "@/lib/email/send";
import { appBaseUrl } from "@/lib/app-url";
import { signupNotificationRecipients } from "@/lib/auth/signup-notification";
import { MAX_ATTEMPTS } from "@/lib/attend/lockout";
import AttendeeLockedOutEmail from "@/emails/attendee-locked-out";

/*
  Tell AADB that an attendee just used their last attempt on a course or event.
  Called from both attendee submit paths right after the final failed row is
  written. Best-effort: a send failure must never change the attendee's result,
  but it is logged so a quiet inbox leaves a trail. Recipients are the AADB ops
  list (AADB_ADMIN_EMAIL, falling back to info@dentalace.org), the same list the
  signup notice uses.
*/
export async function notifyAttendeeLockedOut(input: {
  kind: "course" | "event";
  title: string;
  idNumber: string;
  companyName: string;
  attendeeName: string;
  attendeeEmail: string;
}): Promise<void> {
  try {
    await sendEmail({
      to: signupNotificationRecipients(),
      subject: AttendeeLockedOutEmail.subject({ idNumber: input.idNumber }),
      react: AttendeeLockedOutEmail({
        attendeeName: input.attendeeName,
        attendeeEmail: input.attendeeEmail,
        kindLabel: input.kind === "course" ? "Course" : "Event",
        title: input.title,
        idNumber: input.idNumber,
        companyName: input.companyName,
        maxAttempts: MAX_ATTEMPTS,
        adminUrl: `${appBaseUrl()}/admin/attempts`,
      }),
    });
  } catch (err) {
    console.error("[lockout-notify] notifyAttendeeLockedOut failed", err);
  }
}
