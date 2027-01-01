import type { Metadata } from "next";
import { headers } from "next/headers";
import { Brand } from "@/components/brand";
import { notFound } from "next/navigation";
import { GuestRsvp } from "@/app/(invitation)/i/[accessKey]/guest-rsvp";
import { eventCalendarDate, formatEventTimeRange } from "@/modules/events/event.presentation";
import { getGuestInvitationService } from "@/modules/guest-invitations/guest-invitation.server";
import type { InvitationAccessContext } from "@/modules/guest-invitations/guest-invitation.types";
import { ApplicationError } from "@/server/http/errors";
import { guestRetryAfter } from "@/server/security/guest-rate-limit";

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
  const retryAfter = await guestRetryAfter("invitation", await headers());
  if (retryAfter !== null) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-surface px-4 py-10 font-body-md">
        <section className="w-full max-w-xl rounded-3xl border border-outline-variant/60 bg-white p-7 text-center shadow-xl sm:p-10">
          <Brand href={null} className="justify-center" />
          <h1 className="mt-6 font-headline-lg text-3xl font-semibold text-primary">Please wait before reopening the invitation</h1>
          <p className="mt-3 text-sm leading-6 text-on-surface-variant">
            Too many invitations were opened in a short time. Open your invitation again in about {retryAfter} {retryAfter === 1 ? "second" : "seconds"}.
          </p>
        </section>
      </main>
    );
  }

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
