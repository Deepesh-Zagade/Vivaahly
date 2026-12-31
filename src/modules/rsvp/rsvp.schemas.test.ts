import { describe, expect, it } from "vitest";
import { updateGuestRsvpSchema } from "@/modules/rsvp/rsvp.schemas";

describe("updateGuestRsvpSchema", () => {
  const accessKey = "a".repeat(32);

  it("accepts an attending family count without a cultural maximum", () => {
    expect(updateGuestRsvpSchema.safeParse({ accessKey, rsvpStatus: "ATTENDING", attendeeCount: 25 }).success).toBe(true);
  });

  it("requires at least one attendee when attending", () => {
    const result = updateGuestRsvpSchema.safeParse({ accessKey, rsvpStatus: "ATTENDING", attendeeCount: 0 });
    expect(result.success).toBe(false);
  });

  it("requires a zero count when not attending", () => {
    const result = updateGuestRsvpSchema.safeParse({ accessKey, rsvpStatus: "NOT_ATTENDING", attendeeCount: 2 });
    expect(result.success).toBe(false);
  });
});
