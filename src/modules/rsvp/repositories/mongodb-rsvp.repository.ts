import "server-only";

import { ObjectId, type Collection, type Db, type WithId } from "mongodb";
import type { GuestTag, GuestType } from "@/modules/guests/guest.types";
import type {
  RsvpEventSummary,
  RsvpGuestRow,
  RsvpHubResult,
  RsvpListQuery,
  RsvpRepository,
  RsvpResponse,
  RsvpStatus,
  UpdateGuestRsvpInput,
} from "@/modules/rsvp/rsvp.types";

type GuestDocument = {
  weddingId: ObjectId;
  guestType: GuestType;
  displayName: { en: string; mr?: string };
  primaryContact: {
    name: { en: string; mr?: string };
    email?: string;
    phone?: string;
  };
  tags: GuestTag[];
  status: "ACTIVE" | "REMOVED";
};

type GuestInvitationDocument = {
  weddingId: ObjectId;
  guestId: ObjectId;
  accessKey: string;
  status: "ACTIVE" | "REVOKED";
};

type GuestEventInvitationDocument = {
  weddingId: ObjectId;
  guestId: ObjectId;
  guestInvitationId: ObjectId;
  eventId: ObjectId;
  invitationStatus: "ACTIVE" | "REMOVED";
  rsvpStatus: RsvpStatus;
  attendeeCount: number | null;
  respondedAt?: Date;
  updatedAt: Date;
};

type EventDocument = {
  weddingId: ObjectId;
  title: { en: string; mr?: string };
  startAt: Date;
  endAt: Date;
  venue?: {
    name?: { en?: string; mr?: string };
    address?: { en?: string; mr?: string };
  };
  dressCode?: { en?: string; mr?: string };
  status: "ACTIVE" | "DELETED";
};

const emptyResult = (query: RsvpListQuery): RsvpHubResult => ({
  rows: [],
  events: [],
  eligibleReminderGuestIds: [],
  summary: {
    totalCeremonyResponses: 0,
    responsesLogged: 0,
    awaitingResponse: 0,
    attendingResponses: 0,
    notAttendingResponses: 0,
  },
  total: 0,
  page: query.page,
  pageSize: query.pageSize,
  pageCount: 0,
});

function responseFrom(
  assignment: WithId<GuestEventInvitationDocument>,
  event: WithId<EventDocument>,
): RsvpResponse {
  return {
    eventId: event._id.toHexString(),
    eventTitle: event.title,
    startAt: event.startAt,
    endAt: event.endAt,
    ...(event.venue?.name?.en ? { venueName: event.venue.name.en } : {}),
    ...(event.venue?.address?.en ? { venueAddress: event.venue.address.en } : {}),
    ...(event.dressCode?.en ? { dressCode: event.dressCode.en } : {}),
    status: assignment.rsvpStatus,
    attendeeCount: assignment.attendeeCount,
    respondedAt: assignment.respondedAt ?? null,
  };
}

function rowFrom(
  guest: WithId<GuestDocument>,
  responses: RsvpResponse[],
): RsvpGuestRow {
  const answered = responses.filter((response) => response.status !== "AWAITING_RESPONSE");
  const lastRespondedAt = answered.reduce<Date | null>((latest, response) => {
    if (!response.respondedAt) return latest;
    return !latest || response.respondedAt > latest ? response.respondedAt : latest;
  }, null);
  return {
    guestId: guest._id.toHexString(),
    guestType: guest.guestType,
    displayName: guest.displayName,
    primaryContact: {
      name: guest.primaryContact.name,
      ...(guest.primaryContact.email ? { email: guest.primaryContact.email } : {}),
      ...(guest.primaryContact.phone ? { phone: guest.primaryContact.phone } : {}),
    },
    tags: guest.tags,
    responses,
    answeredCount: answered.length,
    awaitingCount: responses.length - answered.length,
    lastRespondedAt,
  };
}

export class MongoRsvpRepository implements RsvpRepository {
  private readonly guests: Collection<GuestDocument>;
  private readonly invitations: Collection<GuestInvitationDocument>;
  private readonly assignments: Collection<GuestEventInvitationDocument>;
  private readonly events: Collection<EventDocument>;

  constructor(database: Db) {
    this.guests = database.collection("guests");
    this.invitations = database.collection("guestInvitations");
    this.assignments = database.collection("guestEventInvitations");
    this.events = database.collection("events");
  }

  private async activeData(weddingId: ObjectId) {
    const [guests, invitations, assignments, events] = await Promise.all([
      this.guests.find({ weddingId, status: "ACTIVE" }).toArray(),
      this.invitations.find({ weddingId }).toArray(),
      this.assignments.find({ weddingId, invitationStatus: "ACTIVE" }).toArray(),
      this.events.find({ weddingId, status: "ACTIVE" }).sort({ startAt: 1, _id: 1 }).toArray(),
    ]);
    const guestMap = new Map(guests.map((guest) => [guest._id.toHexString(), guest]));
    const eventMap = new Map(events.map((event) => [event._id.toHexString(), event]));
    const invitationMap = new Map(invitations.map((invitation) => [invitation.guestId.toHexString(), invitation]));
    const activeAssignments = assignments.filter(
      (assignment) => guestMap.has(assignment.guestId.toHexString()) && eventMap.has(assignment.eventId.toHexString()),
    );
    return { guests, guestMap, events, eventMap, invitationMap, assignments: activeAssignments };
  }

  async listHub(weddingId: string, query: RsvpListQuery): Promise<RsvpHubResult> {
    if (!ObjectId.isValid(weddingId)) return emptyResult(query);
    const data = await this.activeData(new ObjectId(weddingId));
    const assignmentsByGuest = new Map<string, WithId<GuestEventInvitationDocument>[]>();
    for (const assignment of data.assignments) {
      const key = assignment.guestId.toHexString();
      assignmentsByGuest.set(key, [...(assignmentsByGuest.get(key) ?? []), assignment]);
    }

    const allRows = data.guests
      .map((guest) => {
        const responses = (assignmentsByGuest.get(guest._id.toHexString()) ?? [])
          .map((assignment) => responseFrom(assignment, data.eventMap.get(assignment.eventId.toHexString())!))
          .sort((left, right) => left.startAt.getTime() - right.startAt.getTime());
        return rowFrom(guest, responses);
      })
      .filter((row) => row.responses.length > 0)
      .sort((left, right) => left.displayName.en.localeCompare(right.displayName.en, "en-IN"));

    const normalizedQuery = query.q?.trim().toLocaleLowerCase("en-IN");
    const filtered = allRows.filter((row) => {
      if (query.guestType && row.guestType !== query.guestType) return false;
      if (normalizedQuery) {
        const searchable = [
          row.displayName.en,
          row.displayName.mr,
          row.primaryContact.name.en,
          row.primaryContact.name.mr,
          row.primaryContact.email,
          row.primaryContact.phone,
        ].filter(Boolean).join(" ").toLocaleLowerCase("en-IN");
        if (!searchable.includes(normalizedQuery)) return false;
      }
      const scoped = query.eventId
        ? row.responses.filter((response) => response.eventId === query.eventId)
        : row.responses;
      if (query.eventId && !scoped.length) return false;
      if (query.status && !scoped.some((response) => response.status === query.status)) return false;
      return true;
    });

    const total = filtered.length;
    const pageCount = total ? Math.ceil(total / query.pageSize) : 0;
    const page = pageCount ? Math.min(query.page, pageCount) : query.page;
    const rows = filtered.slice((page - 1) * query.pageSize, page * query.pageSize);
    const summary = {
      totalCeremonyResponses: data.assignments.length,
      responsesLogged: data.assignments.filter((item) => item.rsvpStatus !== "AWAITING_RESPONSE").length,
      awaitingResponse: data.assignments.filter((item) => item.rsvpStatus === "AWAITING_RESPONSE").length,
      attendingResponses: data.assignments.filter((item) => item.rsvpStatus === "ATTENDING").length,
      notAttendingResponses: data.assignments.filter((item) => item.rsvpStatus === "NOT_ATTENDING").length,
    };
    const events: RsvpEventSummary[] = data.events.map((event) => {
      const eventAssignments = data.assignments.filter((assignment) => assignment.eventId.equals(event._id));
      const responsesLogged = eventAssignments.filter((item) => item.rsvpStatus !== "AWAITING_RESPONSE").length;
      return {
        eventId: event._id.toHexString(),
        title: event.title,
        startAt: event.startAt,
        totalInvitations: eventAssignments.length,
        responsesLogged,
        awaitingResponse: eventAssignments.length - responsesLogged,
        attendingResponses: eventAssignments.filter((item) => item.rsvpStatus === "ATTENDING").length,
        notAttendingResponses: eventAssignments.filter((item) => item.rsvpStatus === "NOT_ATTENDING").length,
        expectedAttendees: eventAssignments.reduce((sum, item) => sum + (item.rsvpStatus === "ATTENDING" ? item.attendeeCount ?? 0 : 0), 0),
      };
    });
    const eligibleReminderGuestIds = filtered
      .filter((row) => {
        const invitation = data.invitationMap.get(row.guestId);
        const scoped = query.eventId ? row.responses.filter((response) => response.eventId === query.eventId) : row.responses;
        return Boolean(
          invitation?.status === "ACTIVE" &&
          row.primaryContact.email &&
          scoped.some((response) => response.status === "AWAITING_RESPONSE"),
        );
      })
      .map((row) => row.guestId);

    return { rows, summary, events, eligibleReminderGuestIds, total, page, pageSize: query.pageSize, pageCount };
  }

  async findGuestDetail(weddingId: string, guestId: string) {
    if (!ObjectId.isValid(weddingId) || !ObjectId.isValid(guestId)) return null;
    const data = await this.activeData(new ObjectId(weddingId));
    const guest = data.guestMap.get(guestId);
    if (!guest) return null;
    const responses = data.assignments
      .filter((assignment) => assignment.guestId.equals(guest._id))
      .map((assignment) => responseFrom(assignment, data.eventMap.get(assignment.eventId.toHexString())!))
      .sort((left, right) => left.startAt.getTime() - right.startAt.getTime());
    return rowFrom(guest, responses);
  }

  async updateByAccessKey(
    accessKey: string,
    eventId: string,
    input: UpdateGuestRsvpInput,
    updatedAt: Date,
  ) {
    if (!ObjectId.isValid(eventId)) return false;
    const invitation = await this.invitations.findOne({ accessKey, status: "ACTIVE" });
    if (!invitation) return false;
    const eventObjectId = new ObjectId(eventId);
    const event = await this.events.findOne({
      _id: eventObjectId,
      weddingId: invitation.weddingId,
      status: "ACTIVE",
    }, { projection: { _id: 1 } });
    if (!event) return false;
    const result = await this.assignments.updateOne(
      {
        weddingId: invitation.weddingId,
        guestId: invitation.guestId,
        guestInvitationId: invitation._id,
        eventId: eventObjectId,
        invitationStatus: "ACTIVE",
      },
      {
        $set: {
          rsvpStatus: input.status,
          attendeeCount: input.attendeeCount,
          respondedAt: updatedAt,
          updatedAt,
        },
      },
    );
    return result.matchedCount === 1;
  }
}
