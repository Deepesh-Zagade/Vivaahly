import "server-only";

import { MongoRsvpRepository } from "@/modules/rsvp/repositories/mongodb-rsvp.repository";
import { RsvpService } from "@/modules/rsvp/rsvp.service";
import { getMongoDatabase } from "@/server/providers/mongodb/client";

export async function getRsvpService() {
  return new RsvpService(new MongoRsvpRepository(await getMongoDatabase()));
}
