import { describe, expect, it } from "vitest";
import { familyHeadcountError, type GuestRsvpDraft, pendingRsvpDrafts } from "./guest-rsvp-drafts";

const unanswered: GuestRsvpDraft = { status: null, attendeeCount: "" };
const attending: GuestRsvpDraft = { status: "ATTENDING", attendeeCount: "4" };
const declined: GuestRsvpDraft = { status: "NOT_ATTENDING", attendeeCount: "" };

describe("guest RSVP drafts", () => {
  it("saves two answers without submitting the other four ceremonies", () => {
    const saved = Object.fromEntries(["a", "b", "c", "d", "e", "f"].map((id) => [id, unanswered]));
    const drafts = { ...saved, a: attending, b: declined };

    expect(pendingRsvpDrafts(drafts, saved)).toEqual([
      { eventId: "a", draft: attending },
      { eventId: "b", draft: declined },
    ]);
    expect(pendingRsvpDrafts(saved, saved)).toEqual([]);
  });

  it("only retries unsaved changes after some requests succeed", () => {
    const saved = { a: attending, b: unanswered, c: declined };
    const drafts = { a: attending, b: declined, c: { ...declined, attendeeCount: "3" } };
    expect(pendingRsvpDrafts(drafts, saved)).toEqual([{ eventId: "b", draft: declined }]);
    expect(pendingRsvpDrafts({ ...saved, a: { ...attending, attendeeCount: "2" } }, saved)).toHaveLength(1);
  });

  it("leaves an unanswered ceremony alone after clearing its choice", () => {
    const saved = { a: unanswered, b: attending, c: unanswered };
    const drafts = { a: attending, b: declined, c: declined };
    expect(pendingRsvpDrafts({ ...drafts, a: saved.a, b: saved.b }, saved)).toEqual([
      { eventId: "c", draft: declined },
    ]);
  });

  it("checks whole-number family counts without the prototype's 20-person cap", () => {
    for (const count of ["", "0", "1.5", "-1", "1e2"]) expect(familyHeadcountError(count)).toBeDefined();
    for (const count of ["1", "20", "21", "10000"]) expect(familyHeadcountError(count)).toBeUndefined();
    for (const count of ["10001", "9".repeat(350)]) expect(familyHeadcountError(count)).toContain("or fewer");
  });
});
