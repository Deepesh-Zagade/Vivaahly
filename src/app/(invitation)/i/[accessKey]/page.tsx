import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GuestRsvp } from "@/app/(invitation)/i/[accessKey]/guest-rsvp";
import { eventCalendarDate, formatEventTimeRange } from "@/modules/events/event.presentation";
import { getGuestInvitationService } from "@/modules/guest-invitations/guest-invitation.server";
import type { InvitationAccessContext } from "@/modules/guest-invitations/guest-invitation.types";
import { ApplicationError } from "@/server/http/errors";

export const metadata: Metadata = {
  title: "Wedding invitation",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

export default async function GuestInvitationPage({
  params,
}: {
  params: Promise<{ accessKey: string }>;
}) {
  let invitation: InvitationAccessContext;
  const { accessKey } = await params;
  try {
    invitation = await (await getGuestInvitationService()).resolveAccess(accessKey);
  } catch (error) {
    if (error instanceof ApplicationError && error.code === "NOT_FOUND") notFound();
    throw error;
  }

  const weddingDate = new Intl.DateTimeFormat("en-IN", {
    day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
  }).format(invitation.weddingDate);
  const ceremonyDate = new Intl.DateTimeFormat("en-IN", {
    weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: invitation.weddingTimezone,
  });

  return (
    <GuestRsvp
      key={accessKey}
      accessKey={accessKey}
      guestType={invitation.guestType}
      guestName={invitation.guestName}
      greetingName={invitation.primaryContactName || invitation.guestName}
      coupleName={invitation.coupleName}
      weddingDate={weddingDate}
      weddingCity={invitation.weddingCity}
      events={invitation.events.map((event) => ({
        id: event.id,
        title: event.title.en,
        dateKey: eventCalendarDate(event.startAt, invitation.weddingTimezone),
        dateLabel: ceremonyDate.format(event.startAt),
        timeLabel: formatEventTimeRange(event.startAt, event.endAt, invitation.weddingTimezone, false),
        venue: event.venueName,
        address: event.venueAddress,
        dressCode: event.dressCode,
        status: event.rsvpStatus ?? "AWAITING_RESPONSE",
        attendeeCount: event.attendeeCount ?? null,
      }))}
    />
  );
}
