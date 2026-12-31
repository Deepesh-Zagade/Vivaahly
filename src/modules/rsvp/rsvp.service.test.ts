import { describe, expect, it } from "vitest";
import { RsvpService } from "@/modules/rsvp/rsvp.service";
import type { RsvpRepository, UpdateGuestRsvpInput } from "@/modules/rsvp/rsvp.types";

class FakeRepository implements RsvpRepository {
  updated: UpdateGuestRsvpInput | null = null;
  async listHub(): Promise<never> { throw new Error("unused"); }
  async findGuestDetail(): Promise<null> { return null; }
  async updateByAccessKey(_accessKey: string, _eventId: string, input: UpdateGuestRsvpInput) { this.updated = input; return true; }
}

describe("RsvpService", () => {
  it("normalizes not-attending counts to zero", async () => {
    const repository = new FakeRepository();
    const service = new RsvpService(repository);
    await service.updateGuestResponse("key", "event", "FAMILY", { status: "NOT_ATTENDING", attendeeCount: 7 });
    expect(repository.updated).toEqual({ status: "NOT_ATTENDING", attendeeCount: 0 });
  });

  it("does not allow an individual attendance count other than one", async () => {
    const service = new RsvpService(new FakeRepository());
    await expect(service.updateGuestResponse("key", "event", "INDIVIDUAL", { status: "ATTENDING", attendeeCount: 2 })).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  });

  it("allows a family count greater than one", async () => {
    const repository = new FakeRepository();
    const service = new RsvpService(repository);
    await service.updateGuestResponse("key", "event", "FAMILY", { status: "ATTENDING", attendeeCount: 8 });
    expect(repository.updated).toEqual({ status: "ATTENDING", attendeeCount: 8 });
  });
});
