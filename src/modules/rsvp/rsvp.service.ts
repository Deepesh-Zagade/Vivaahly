import "server-only";

import type { OrganizerMembershipContext } from "@/modules/wedding/wedding.types";
import type { RsvpListQuery, RsvpRepository, UpdateGuestRsvpInput } from "@/modules/rsvp/rsvp.types";
import { notFoundError, validationError } from "@/server/http/errors";

export class RsvpService {
  constructor(
    private readonly repository: RsvpRepository,
    private readonly now: () => Date = () => new Date(),
  ) {}

  listHub(membership: OrganizerMembershipContext, query: RsvpListQuery) {
    return this.repository.listHub(membership.weddingId, query);
  }

  async getGuest(membership: OrganizerMembershipContext, guestId: string) {
    const guest = await this.repository.findGuestDetail(membership.weddingId, guestId);
    if (!guest) throw notFoundError("RSVP record not found.");
    return guest;
  }

  async updateGuestResponse(
    accessKey: string,
    eventId: string,
    guestType: "INDIVIDUAL" | "FAMILY",
    input: UpdateGuestRsvpInput,
  ) {
    const normalized = input.status === "NOT_ATTENDING"
      ? { ...input, attendeeCount: 0 }
      : input;
    if (normalized.status === "ATTENDING" && guestType === "INDIVIDUAL" && normalized.attendeeCount !== 1) {
      throw validationError("Individual attendance must be recorded as one guest.", {
        fieldErrors: { attendeeCount: ["Individual attendance must be recorded as one guest."] },
      });
    }
    const updated = await this.repository.updateByAccessKey(
      accessKey,
      eventId,
      normalized,
      this.now(),
    );
    if (!updated) throw notFoundError("This ceremony is no longer available for RSVP.");
  }
}
