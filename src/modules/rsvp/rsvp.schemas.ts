import { z } from "zod";
import { MAX_RSVP_ATTENDEES, RSVP_STATUSES } from "@/modules/rsvp/rsvp.types";

const objectId = z.string().regex(/^[a-f\d]{24}$/iu, "Choose a valid record.");

export const rsvpListQuerySchema = z.object({
  q: z.string().trim().max(120).optional().or(z.literal("")),
  status: z.enum(RSVP_STATUSES).optional().or(z.literal("")),
  guestType: z.enum(["INDIVIDUAL", "FAMILY"]).optional().or(z.literal("")),
  eventId: objectId.optional().or(z.literal("")),
  page: z.coerce.number().int().min(1).catch(1),
  pageSize: z.coerce.number().int().refine((value) => [10, 50, 100].includes(value)).catch(10),
}).transform((value) => ({
  ...value,
  q: value.q || undefined,
  status: value.status || undefined,
  guestType: value.guestType || undefined,
  eventId: value.eventId || undefined,
}));

export const updateGuestRsvpSchema = z.object({
  accessKey: z.string().trim().min(32).max(128),
  rsvpStatus: z.enum(["ATTENDING", "NOT_ATTENDING"]),
  attendeeCount: z.coerce.number().int().min(0).max(MAX_RSVP_ATTENDEES),
}).superRefine((value, context) => {
  if (value.rsvpStatus === "NOT_ATTENDING" && value.attendeeCount !== 0) {
    context.addIssue({ code: "custom", path: ["attendeeCount"], message: "Not-attending responses must have an attendee count of zero." });
  }
  if (value.rsvpStatus === "ATTENDING" && value.attendeeCount < 1) {
    context.addIssue({ code: "custom", path: ["attendeeCount"], message: "Enter at least one attendee." });
  }
});

export type UpdateGuestRsvpRequest = z.infer<typeof updateGuestRsvpSchema>;
