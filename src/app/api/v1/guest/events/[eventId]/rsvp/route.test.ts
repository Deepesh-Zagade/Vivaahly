import { beforeEach, describe, expect, it, vi } from "vitest";
import { PATCH } from "./route";

const mocks = vi.hoisted(() => ({
  guestRetryAfter: vi.fn(),
  resolveAccess: vi.fn(),
  updateGuestResponse: vi.fn(),
}));
vi.mock("@/server/security/guest-rate-limit", () => ({ guestRetryAfter: mocks.guestRetryAfter }));
vi.mock("@/modules/guest-invitations/guest-invitation.server", () => ({
  getGuestInvitationService: async () => ({ resolveAccess: mocks.resolveAccess }),
}));
vi.mock("@/modules/rsvp/rsvp.server", () => ({
  getRsvpService: async () => ({ updateGuestResponse: mocks.updateGuestResponse }),
}));

const eventId = "a".repeat(24);
const accessKey = "X".repeat(43);

function request(body: string) {
  return new Request("https://qa.example.test/api/v1/guest/events/" + eventId + "/rsvp", {
    method: "PATCH",
    headers: { origin: "https://qa.example.test", "content-type": "application/json" },
    body,
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.resolveAccess.mockResolvedValue({ guestType: "FAMILY" });
});

describe("guest RSVP rate limit", () => {
  it("rejects with 429 before resolving an invitation or writing an RSVP", async () => {
    mocks.guestRetryAfter.mockResolvedValue(24);
    const response = await PATCH(request("{"), { params: Promise.resolve({ eventId }) });
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("24");
    await expect(response.json()).resolves.toMatchObject({ error: { code: "RATE_LIMITED" } });
    expect(mocks.resolveAccess).not.toHaveBeenCalled();
    expect(mocks.updateGuestResponse).not.toHaveBeenCalled();
  });

  it("allows the same RSVP to save after the cooldown", async () => {
    mocks.guestRetryAfter.mockResolvedValue(null);
    const response = await PATCH(request(JSON.stringify({
      accessKey, rsvpStatus: "ATTENDING", attendeeCount: 3,
    })), { params: Promise.resolve({ eventId }) });
    expect(response.status).toBe(200);
    expect(mocks.updateGuestResponse).toHaveBeenCalledWith(
      accessKey, eventId, "FAMILY", { status: "ATTENDING", attendeeCount: 3 },
    );
  });
});
