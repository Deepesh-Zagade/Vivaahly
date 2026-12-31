import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { RsvpHub, type SerializedRsvpEventSummary, type SerializedRsvpRow } from "@/app/(organizer)/app/invitations/rsvp/rsvp-hub";
import { requireCurrentOrganizer } from "@/modules/auth/auth.server";
import { getGuestInvitationService } from "@/modules/guest-invitations/guest-invitation.server";
import { rsvpListQuerySchema } from "@/modules/rsvp/rsvp.schemas";
import { getRsvpService } from "@/modules/rsvp/rsvp.server";
import type { RsvpListQuery } from "@/modules/rsvp/rsvp.types";
import { getWeddingService } from "@/modules/wedding/wedding.server";

export const metadata: Metadata = { title: "RSVP responses" };
export const dynamic = "force-dynamic";

type RawSearchParams = Record<string, string | string[] | undefined>;

export default async function RsvpResponsesPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const [rawQuery, organizer] = await Promise.all([searchParams, requireCurrentOrganizer()]);
  const membership = organizer.membership;
  if (!membership) redirect("/app/onboarding");

  const query = parseQuery(rawQuery);
  const [result, wedding, reminderCampaigns] = await Promise.all([
    getRsvpService().then((service) => service.listHub(membership, query)),
    getWeddingService().then((service) => service.getWeddingForOrganizer(membership)),
    getGuestInvitationService().then((service) => service.listPendingReminderCampaigns(membership)),
  ]);
  const canonicalPage = result.pageCount ? result.page : 1;
  if (result.pageCount && canonicalPage !== query.page) redirect(buildRsvpHref({ ...query, page: canonicalPage }));

  const rows: SerializedRsvpRow[] = result.rows.map((row) => ({
    ...row,
    lastRespondedAt: row.lastRespondedAt?.toISOString() ?? null,
    responses: row.responses.map((response) => ({
      ...response,
      startAt: response.startAt.toISOString(),
      endAt: response.endAt.toISOString(),
      respondedAt: response.respondedAt?.toISOString() ?? null,
    })),
  }));
  const events: SerializedRsvpEventSummary[] = result.events.map((event) => ({
    ...event,
    startAt: event.startAt.toISOString(),
  }));

  const pendingReminderCampaigns = reminderCampaigns.map((campaign) => ({
    ...campaign,
    createdAt: campaign.createdAt.toISOString(),
  }));
  return <RsvpHub pendingReminderCampaigns={pendingReminderCampaigns} rows={rows} events={events} summary={result.summary} eligibleReminderGuestIds={result.eligibleReminderGuestIds} query={{ ...query, page: canonicalPage }} total={result.total} page={canonicalPage} pageCount={result.pageCount} timezone={wedding.timezone} />;
}

function parseQuery(raw: RawSearchParams): RsvpListQuery {
  const parsed = rsvpListQuerySchema.safeParse({
    q: first(raw.q),
    status: first(raw.status),
    guestType: first(raw.guestType),
    eventId: first(raw.eventId),
    page: first(raw.page),
    pageSize: first(raw.pageSize),
  });
  return parsed.success ? parsed.data : { page: 1, pageSize: 10 };
}

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function buildRsvpHref(query: RsvpListQuery) {
  const parameters = new URLSearchParams();
  if (query.q) parameters.set("q", query.q);
  if (query.status) parameters.set("status", query.status);
  if (query.guestType) parameters.set("guestType", query.guestType);
  if (query.eventId) parameters.set("eventId", query.eventId);
  if (query.page > 1) parameters.set("page", String(query.page));
  if (query.pageSize !== 10) parameters.set("pageSize", String(query.pageSize));
  return parameters.size ? `/app/invitations/rsvp?${parameters}` : "/app/invitations/rsvp";
}
