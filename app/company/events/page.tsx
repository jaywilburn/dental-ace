import Link from "next/link";
import { ConsolePageHeader as PageHeader } from "@/components/console/console-shell";
import { requireDentalAce } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { reviseEvent } from "@/lib/company/resubmit-actions";
import { eventAssetUrls, eventAssetsReady } from "@/lib/events/event-assets";
import type { ApplicationStatus, EventType } from "@prisma/client";

/*
  Events index. Events now run through their own accreditation lifecycle
  (DRAFT -> PENDING -> APPROVED), submitted via the wizard at /company/events/new.
  Approved events expose their assets (Weeks 5-6 / milestone M3).
*/

const STATUS_TAG: Record<ApplicationStatus, { label: string; className: string }> = {
  DRAFT: { label: "Draft", className: "tag" },
  PENDING: { label: "In review", className: "tag-pending" },
  APPROVED: { label: "Approved", className: "tag-approved" },
  REJECTED: { label: "Not approved", className: "tag-rejected" },
};

const TYPE_SHORT: Record<EventType, string> = {
  FULL_EVENT_QUIZ: "Full · single use",
  FULL_PER_COURSE: "Full · reused",
  SELECTIVE_INLINE: "Selective · single use",
  SELECTIVE_PER_COURSE: "Selective · reused",
};

/* Every ?error= this page can be redirected to, from ensureEventDraft and
   lib/company/resubmit-actions.ts. Without these the redirects were silent:
   the provider landed here with a query param and no explanation, which is the
   same dead end the attendee form had. */
const EVENT_ERRORS: Record<string, string> = {
  draft_not_found:
    "That event draft could not be opened. It may already have been submitted, or it belongs to another company.",
  multiple_drafts:
    "You have more than one event in progress. Open the one you want from the list below.",
  revise_not_found: "That event could not be found.",
  revise_not_allowed:
    "Only a rejected event can be revised. This one is not rejected.",
  revise_failed: "Could not start the revision. Please try again.",
};

export default async function EventsIndexPage({
  searchParams,
}: {
  searchParams: Promise<{ just?: string; error?: string }>;
}) {
  const user = await requireDentalAce();
  const { just, error } = await searchParams;

  const company = user.companyId
    ? await prisma.company.findUnique({ where: { id: user.companyId }, select: { name: true } })
    : null;
  const events = user.companyId
    ? await prisma.event.findMany({
        where: { companyId: user.companyId },
        orderBy: { createdAt: "desc" },
        include: { sessions: { select: { courseId: true } } },
        take: 50,
      })
    : [];

  // Signed download URLs (self-healing) for approved events' QR + approval letter.
  const assets = new Map<
    string,
    { qrViewUrl: string | null; qrDownloadUrl: string | null; letterDownloadUrl: string | null }
  >();
  await Promise.all(
    // eventAssetsReady narrows eventIdNumber/approvedAt/expiresAt to non-null.
    events.filter(eventAssetsReady).map(async (e) => {
      assets.set(
        e.id,
        await eventAssetUrls({
          attendeeLinkToken: e.attendeeLinkToken,
          qrCodeUrl: e.qrCodeUrl,
          approvalLetterUrl: e.approvalLetterUrl,
          eventIdNumber: e.eventIdNumber,
          eventName: e.name,
          companyName: company?.name ?? "",
          totalHours: e.totalHours ? Number(e.totalHours) : 0,
          approvedAt: e.approvedAt,
          expiresAt: e.expiresAt,
        }),
      );
    }),
  );

  return (
    <div className="page-wide">
      <PageHeader
        title="Events"
        subtitle="Accredit a multi-session event. Attendees receive one certificate for the event."
        action={
          <Link href="/company/events/new" className="btn btn-primary">
            New event
          </Link>
        }
      />

      {just === "submitted" ? (
        <p className="banner banner-ok" role="status">
          Event submitted for review.
        </p>
      ) : null}

      {error ? (
        <p className="banner banner-error" role="alert">
          {EVENT_ERRORS[error] ?? "Something went wrong. Please try again."}
        </p>
      ) : null}

      <section className="panel" style={{ padding: 0, overflow: "hidden" }}>
        {events.length === 0 ? (
          <div className="empty-state" style={{ padding: "32px 24px", textAlign: "center" }}>
            <strong>No events yet</strong>
            <p style={{ maxWidth: "46ch", margin: "4px auto 16px" }}>
              Create an event to bundle multiple sessions into a single accredited certificate for your
              attendees.
            </p>
            <Link href="/company/events/new" className="btn btn-primary">
              Create your first event
            </Link>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="data-table wide">
              <thead>
                <tr>
                  <th>Event</th>
                  <th>Date</th>
                  <th>Type</th>
                  <th className="num">Sessions</th>
                  <th>Status</th>
                  <th>For attendees</th>
                </tr>
              </thead>
              <tbody>
                {events.map((event) => {
                  const asset = assets.get(event.id);
                  const status = STATUS_TAG[event.status];
                  return (
                    <tr key={event.id}>
                      <td>
                        {event.status === "DRAFT" ? (
                          <span className="cell-course">{event.name || "Untitled draft"}</span>
                        ) : (
                          <Link href={`/company/events/${event.id}`} className="cell-course text-link">
                            {event.name || "Untitled event"}
                          </Link>
                        )}
                        {event.eventIdNumber ? <span className="cell-id">{event.eventIdNumber}</span> : null}
                      </td>
                      <td style={{ whiteSpace: "nowrap" }}>{event.eventDate || "Not set"}</td>
                      <td style={{ whiteSpace: "nowrap" }}>
                        {event.eventType ? TYPE_SHORT[event.eventType] : "Not chosen"}
                      </td>
                      <td className="num">{event.sessions.length}</td>
                      <td>
                        <span className={status.className}>{status.label}</span>
                      </td>
                      <td>
                        {event.status === "DRAFT" ? (
                          <Link href={`/company/events/new?eventId=${event.id}`} className="open-btn">
                            Continue
                          </Link>
                        ) : eventAssetsReady(event) ? (
                          <div className="deliverable-cell">
                            {asset?.qrViewUrl && asset?.qrDownloadUrl ? (
                              <span className="qr-block">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={asset.qrViewUrl}
                                  alt={`Attendee QR code for ${event.name || event.eventIdNumber}`}
                                  width={88}
                                  height={88}
                                  className="qr-thumb"
                                />
                                <a href={asset.qrDownloadUrl} className="text-link">
                                  Download QR
                                </a>
                              </span>
                            ) : (
                              <span className="row-meta">QR unavailable</span>
                            )}
                            <div className="deliverable-links">
                              <Link href={`/attend/event/${event.attendeeLinkToken}`} className="text-link">
                                Attendee link
                              </Link>
                              {asset?.letterDownloadUrl ? (
                                <a
                                  href={asset.letterDownloadUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-link"
                                >
                                  Approval letter
                                </a>
                              ) : null}
                              <a
                                href={`/api/events/${event.id}/badge`}
                                className="text-link"
                                title="Download marketing logo"
                              >
                                Marketing logo
                              </a>
                            </div>
                          </div>
                        ) : event.status === "REJECTED" ? (
                          <div className="deliverable-links">
                            <form action={reviseEvent}>
                              <input type="hidden" name="eventId" value={event.id} />
                              <button type="submit" className="btn btn-primary">
                                Revise and resubmit
                              </button>
                            </form>
                            <span className="row-meta">No credit required</span>
                            <Link href={`/company/events/${event.id}`} className="text-link">
                              View feedback
                            </Link>
                          </div>
                        ) : (
                          <span className="row-meta">
                            {event.status === "PENDING" ? "Available after approval" : "Not available yet"}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
