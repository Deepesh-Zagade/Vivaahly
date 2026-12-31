import type { GuestTag, GuestType } from "@/modules/guests/guest.types";
import type { LocalizedText, OrganizerMembershipContext } from "@/modules/wedding/wedding.types";

export const RSVP_STATUSES = [
  "AWAITING_RESPONSE",
  "ATTENDING",
  "NOT_ATTENDING",
] as const;

export type RsvpStatus = (typeof RSVP_STATUSES)[number];

export const MAX_RSVP_ATTENDEES = 10_000;

export type RsvpResponse = {
  eventId: string;
  eventTitle: LocalizedText;
  startAt: Date;
  endAt: Date;
  venueName?: string;
  venueAddress?: string;
  dressCode?: string;
  status: RsvpStatus;
  attendeeCount: number | null;
  respondedAt: Date | null;
};

export type RsvpGuestRow = {
  guestId: string;
  guestType: GuestType;
  displayName: LocalizedText;
  primaryContact: { name: LocalizedText; email?: string; phone?: string };
  tags: GuestTag[];
  responses: RsvpResponse[];
  answeredCount: number;
  awaitingCount: number;
  lastRespondedAt: Date | null;
};

export type RsvpSummary = {
  totalCeremonyResponses: number;
  responsesLogged: number;
  awaitingResponse: number;
  attendingResponses: number;
  notAttendingResponses: number;
};

export type RsvpEventSummary = {
  eventId: string;
  title: LocalizedText;
  startAt: Date;
  totalInvitations: number;
  responsesLogged: number;
  awaitingResponse: number;
  attendingResponses: number;
  notAttendingResponses: number;
  expectedAttendees: number;
};

export type RsvpListQuery = {
  q?: string;
  status?: RsvpStatus;
  guestType?: GuestType;
  eventId?: string;
  page: number;
  pageSize: number;
};

export type RsvpHubResult = {
  rows: RsvpGuestRow[];
  summary: RsvpSummary;
  events: RsvpEventSummary[];
  eligibleReminderGuestIds: string[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
};

export type RsvpGuestDetail = RsvpGuestRow;

export type UpdateGuestRsvpInput = {
  status: Exclude<RsvpStatus, "AWAITING_RESPONSE">;
  attendeeCount: number;
};

export interface RsvpRepository {
  listHub(weddingId: string, query: RsvpListQuery): Promise<RsvpHubResult>;
  findGuestDetail(weddingId: string, guestId: string): Promise<RsvpGuestDetail | null>;
  updateByAccessKey(
    accessKey: string,
    eventId: string,
    input: UpdateGuestRsvpInput,
    updatedAt: Date,
  ): Promise<boolean>;
}

export interface RsvpServiceContract {
  listHub(membership: OrganizerMembershipContext, query: RsvpListQuery): Promise<RsvpHubResult>;
}
