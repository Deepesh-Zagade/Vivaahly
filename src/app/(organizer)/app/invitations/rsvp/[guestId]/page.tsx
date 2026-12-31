import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireCurrentOrganizer } from "@/modules/auth/auth.server";
import { formatEventDay, formatEventTimeRange } from "@/modules/events/event.presentation";
import { getRsvpService } from "@/modules/rsvp/rsvp.server";
import { getWeddingService } from "@/modules/wedding/wedding.server";
import { UiIcon } from "@/components/ui-icon";

export const metadata: Metadata = { title: "Guest RSVP details" };
export const dynamic = "force-dynamic";

export default async function RsvpGuestDetailPage({ params, searchParams }: { params: Promise<{ guestId: string }>; searchParams: Promise<{ returnTo?: string }> }) {
  const organizer = await requireCurrentOrganizer();
  if (!organizer.membership) redirect("/app/onboarding");
  const [{ guestId }, rawSearch] = await Promise.all([params, searchParams]);
  const [guest, wedding] = await Promise.all([
    (await getRsvpService()).getGuest(organizer.membership, guestId),
    (await getWeddingService()).getWeddingForOrganizer(organizer.membership),
  ]);
  const returnTo = safeReturnTo(rawSearch.returnTo);

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-5 sm:px-6 lg:px-8 lg:py-7">
      <Link href={returnTo} className="inline-flex items-center gap-2 text-sm font-semibold text-primary hover:underline"><UiIcon name="arrow-left" className="h-4 w-4" />Back to RSVP responses</Link>
      <header className="mt-3 border-b border-outline-variant/60 pb-3">
        <div className="flex flex-wrap items-center gap-3"><h1 className="font-headline-lg text-4xl text-primary sm:text-5xl">{guest.displayName.en}</h1><span className="rounded-full bg-surface-container-high px-3 py-1 text-[10px] font-semibold uppercase tracking-wider">{guest.guestType === "FAMILY" ? "Family invitation" : "Individual guest"}</span></div>
        <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-on-surface-variant"><span className="inline-flex items-center gap-1.5"><UiIcon name="mail" className="h-4 w-4 text-secondary" />{guest.primaryContact.email ?? "No email address on record"}</span>{guest.primaryContact.phone ? <span className="inline-flex items-center gap-1.5"><UiIcon name="phone" className="h-4 w-4 text-secondary" />{guest.primaryContact.phone}</span> : null}</div>
      </header>

      <section className="mt-4 grid gap-3 sm:grid-cols-3">
        <SummaryCard label="Invited ceremonies" value={guest.responses.length} />
        <SummaryCard label="Ceremonies answered" value={guest.answeredCount} />
        <SummaryCard label="Awaiting response" value={guest.awaitingCount} tone={guest.awaitingCount ? "attention" : "complete"} />
      </section>

      <section className="mt-4 rounded-2xl border border-outline-variant/60 bg-white p-4 shadow-sm sm:px-5 sm:py-4">
        <div className="flex flex-col gap-1.5 border-b border-outline-variant/60 pb-3 sm:flex-row sm:items-center sm:justify-between sm:gap-5"><div className="flex flex-wrap items-center gap-2"><h2 className="font-headline-lg text-2xl text-primary">Ceremony attendance</h2><span className="rounded-full bg-primary-fixed/60 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-primary">Read-only</span></div><p className="max-w-md text-xs leading-5 text-on-surface-variant sm:text-right">Guests update these responses through their private invitation link.</p></div>
        <div className="divide-y divide-outline-variant/60">
          {guest.responses.map((response) => (
            <article key={response.eventId} className="grid gap-3 py-4 sm:grid-cols-[1fr_auto] sm:items-center">
              <div><h3 className="font-headline-lg text-xl font-semibold text-on-surface">{response.eventTitle.en}</h3><p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-on-surface-variant"><span className="inline-flex items-center gap-1"><UiIcon name="calendar" className="h-3.5 w-3.5" />{formatEventDay(response.startAt, wedding.timezone)}</span><span className="inline-flex items-center gap-1"><UiIcon name="clock" className="h-3.5 w-3.5" />{formatEventTimeRange(response.startAt, response.endAt, wedding.timezone, false)}</span></p>{response.venueName ? <p className="mt-1 flex items-center gap-1 text-xs text-on-surface-variant"><UiIcon name="map-pin" className="h-3.5 w-3.5" />{response.venueName}</p> : null}</div>
              <ResponseStatus status={response.status} count={response.attendeeCount} />
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}

function safeReturnTo(value?: string) {
  if (!value) return "/app/invitations/rsvp";
  return value.startsWith("/app/invitations/rsvp") && !value.startsWith("//") ? value : "/app/invitations/rsvp";
}

function SummaryCard({ label, value, tone }: { label: string; value: number; tone?: "attention" | "complete" }) {
  const color = tone === "attention" ? "text-secondary" : tone === "complete" ? "text-emerald-700" : "text-primary";
  return <div className="rounded-2xl border border-outline-variant/60 bg-white px-4 py-3 shadow-sm"><div className="flex items-center justify-between gap-3"><p className="text-[10px] font-semibold uppercase tracking-wider text-on-surface-variant">{label}</p><p className={`font-headline-lg text-3xl ${color}`}>{value}</p></div></div>;
}

function ResponseStatus({ status, count }: { status: "AWAITING_RESPONSE" | "ATTENDING" | "NOT_ATTENDING"; count: number | null }) {
  if (status === "ATTENDING") return <div className="w-fit rounded-xl bg-emerald-50 px-4 py-2 text-right text-emerald-800"><p className="text-sm font-semibold">Attending</p><p className="text-xs">{count} {count === 1 ? "attendee" : "attendees"}</p></div>;
  if (status === "NOT_ATTENDING") return <div className="w-fit rounded-xl bg-surface-container-high px-4 py-2 text-outline"><p className="text-sm font-semibold">Not attending</p><p className="text-xs">Response received</p></div>;
  return <div className="w-fit rounded-xl bg-secondary-fixed px-4 py-2 text-secondary"><p className="text-sm font-semibold">Awaiting response</p><p className="text-xs">No RSVP submitted</p></div>;
}
