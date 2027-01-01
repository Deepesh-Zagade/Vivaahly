import { afterEach, describe, expect, it, vi } from "vitest";
import { MongoServerError } from "mongodb";
import { guestRetryAfter } from "@/server/security/guest-rate-limit";

const { findOneAndUpdate } = vi.hoisted(() => ({ findOneAndUpdate: vi.fn() }));
vi.mock("@/server/providers/mongodb/client", () => ({
  getMongoDatabase: async () => ({ collection: () => ({ findOneAndUpdate }) }),
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
  findOneAndUpdate.mockReset();
});

describe("guest rate limits", () => {
  it("maintains separate shared counters and waits after each route's threshold", async () => {
    vi.stubEnv("VERCEL", "1");
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-28T12:00:00Z"));
    const headers = new Headers({ "x-vercel-forwarded-for": "203.0.113.25" });
    const expiresAt = new Date(Date.now() + 25_500);
    findOneAndUpdate
      .mockResolvedValueOnce({ count: 60, expiresAt })
      .mockResolvedValueOnce({ count: 61, expiresAt })
      .mockResolvedValueOnce({ count: 120, expiresAt })
      .mockResolvedValueOnce({ count: 121, expiresAt });

    await expect(guestRetryAfter("invitation", headers)).resolves.toBeNull();
    await expect(guestRetryAfter("invitation", headers)).resolves.toBe(26);
    await expect(guestRetryAfter("rsvp", headers)).resolves.toBeNull();
    await expect(guestRetryAfter("rsvp", headers)).resolves.toBe(26);
    const [entry, blockedEntry, rsvp, blockedRsvp] = findOneAndUpdate.mock.calls;
    expect(entry[0]).toEqual(blockedEntry[0]);
    expect(rsvp[0]).toEqual(blockedRsvp[0]);
    expect(rsvp[0]).not.toEqual(entry[0]);
    expect(entry[0]._id).toMatch(/^[a-f0-9]{64}$/);
    expect(entry[2]).toEqual({ upsert: true, returnDocument: "after" });
  });

  it("uses the hosting platform's client address and ignores untrusted local headers", async () => {
    const address = new Headers({ "x-vercel-forwarded-for": "2001:0db8:0:0:0:0:0:4" });
    const equivalent = new Headers({
      "x-vercel-forwarded-for": "2001:db8::4",
      "x-forwarded-for": "203.0.113.4",
    });
    findOneAndUpdate.mockResolvedValue({ count: 1 });
    vi.stubEnv("VERCEL", "1");
    await guestRetryAfter("rsvp", address);
    await guestRetryAfter("rsvp", equivalent);
    expect(findOneAndUpdate.mock.calls[0][0]).toEqual(findOneAndUpdate.mock.calls[1][0]);

    vi.stubEnv("VERCEL", "");
    await guestRetryAfter("rsvp", address);
    await guestRetryAfter("rsvp", new Headers());
    expect(findOneAndUpdate.mock.calls[2][0]).toEqual(findOneAndUpdate.mock.calls[3][0]);
    expect(findOneAndUpdate.mock.calls[2][0]).not.toEqual(findOneAndUpdate.mock.calls[0][0]);
  });

  it("retries a concurrent first write and surfaces a database outage", async () => {
    findOneAndUpdate
      .mockRejectedValueOnce(new MongoServerError({ code: 11000 }))
      .mockResolvedValueOnce({ count: 2 });
    await expect(guestRetryAfter("invitation", new Headers())).resolves.toBeNull();
    expect(findOneAndUpdate).toHaveBeenCalledTimes(2);

    const error = new Error("Database unavailable");
    findOneAndUpdate.mockRejectedValueOnce(error);
    await expect(guestRetryAfter("invitation", new Headers())).rejects.toBe(error);
  });
});
