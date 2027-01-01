import "server-only";

import { createHash } from "node:crypto";
import { isIP, SocketAddress } from "node:net";
import { MongoServerError, type Db } from "mongodb";
import { getMongoDatabase } from "@/server/providers/mongodb/client";

const WINDOW_MS = 60_000;
const limits = { invitation: 60, rsvp: 120 } as const;
const collectionName = "guestRateLimits";
type GuestRateLimitScope = keyof typeof limits;

type Counter = {
  _id: string;
  count: number;
  expiresAt: Date;
};

function clientBucket(headers: Pick<Headers, "get">) {
  const address = process.env.VERCEL === "1" ? headers.get("x-vercel-forwarded-for")?.trim() : undefined;
  if (!address) return "unidentified";
  switch (isIP(address)) {
    case 4:
      return address;
    case 6:
      return new SocketAddress({ family: "ipv6", address }).address;
    default:
      return "unidentified";
  }
}

export async function guestRetryAfter(
  scope: GuestRateLimitScope,
  headers: Pick<Headers, "get">,
): Promise<number | null> {
  const id = createHash("sha256").update(scope).update(":").update(clientBucket(headers)).digest("hex");
  const counters = (await getMongoDatabase()).collection<Counter>(collectionName);
  const limit = limits[scope];
  const newWindow = { $lte: [{ $ifNull: ["$expiresAt", new Date(0)] }, "$$NOW"] };
  const update = [
    {
      $set: {
        count: {
          $cond: [newWindow, 1, { $min: [{ $add: ["$count", 1] }, limit + 1] }],
        },
        expiresAt: { $cond: [newWindow, { $add: ["$$NOW", WINDOW_MS] }, "$expiresAt"] },
      },
    },
  ];
  const consume = () => counters.findOneAndUpdate(
    { _id: id }, update, { upsert: true, returnDocument: "after" },
  );

  // The unique _id keeps concurrent first hits in one counter.
  const result = await consume().catch((error: unknown) => {
    if (error instanceof MongoServerError && error.code === 11000) return consume();
    throw error;
  });
  if (!result) throw new Error("Guest rate limit counter was not returned.");
  if (result.count <= limit) return null;
  return Math.min(WINDOW_MS / 1000, Math.max(1, Math.ceil((result.expiresAt.getTime() - Date.now()) / 1000)));
}

export function ensureGuestRateLimitIndexes(database: Db) {
  return database.collection<Counter>(collectionName).createIndex(
    { expiresAt: 1 },
    { name: "ttl_guest_rate_limits", expireAfterSeconds: 0 },
  );
}
