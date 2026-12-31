import { MAX_RSVP_ATTENDEES, type UpdateGuestRsvpInput } from "@/modules/rsvp/rsvp.types";

export type GuestRsvpDraft = {
  status: UpdateGuestRsvpInput["status"] | null;
  attendeeCount: string;
};

export function pendingRsvpDrafts(
  drafts: Record<string, GuestRsvpDraft>,
  saved: Record<string, GuestRsvpDraft>,
) {
  return Object.entries(drafts).flatMap(([eventId, draft]) => {
    if (!draft.status) return [];
    const previous = saved[eventId];
    if (
      draft.status === previous?.status &&
      (draft.status === "NOT_ATTENDING" || draft.attendeeCount === previous.attendeeCount)
    ) return [];
    return [{ eventId, draft: { ...draft, status: draft.status } }];
  });
}

export function familyHeadcountError(value: string) {
  const digits = value.trim();
  if (!/^\d+$/.test(digits) || Number(digits) < 1) return "Enter a whole number of at least 1.";
  if (Number(digits) > MAX_RSVP_ATTENDEES) return "Enter a headcount of " + MAX_RSVP_ATTENDEES.toLocaleString("en-IN") + " or fewer.";
}
