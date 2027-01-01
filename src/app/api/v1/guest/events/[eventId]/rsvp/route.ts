import { updateGuestRsvpSchema } from "@/modules/rsvp/rsvp.schemas";
import { getRsvpService } from "@/modules/rsvp/rsvp.server";
import { getGuestInvitationService } from "@/modules/guest-invitations/guest-invitation.server";
import { apiDataResponse, apiErrorResponse, getRequestId, parseJson } from "@/server/http/api";
import { rateLimitedError } from "@/server/http/errors";
import { guestRetryAfter } from "@/server/security/guest-rate-limit";
import { assertSameOrigin } from "@/server/security/same-origin";

export const runtime = "nodejs";

export async function PATCH(request: Request, context: { params: Promise<{ eventId: string }> }) {
  const requestId = getRequestId(request);
  const startedAt = Date.now();
  try {
    assertSameOrigin(request);
    const retryAfter = await guestRetryAfter("rsvp", request.headers);
    if (retryAfter !== null) {
      throw rateLimitedError("Too many RSVP requests. Wait a moment and try again.", retryAfter);
    }
    const input = await parseJson(request, updateGuestRsvpSchema);
    const invitation = await (await getGuestInvitationService()).resolveAccess(input.accessKey);
    await (await getRsvpService()).updateGuestResponse(
      input.accessKey,
      (await context.params).eventId,
      invitation.guestType,
      { status: input.rsvpStatus, attendeeCount: input.attendeeCount },
    );
    return apiDataResponse({ saved: true }, requestId);
  } catch (error) {
    return apiErrorResponse(error, request, requestId, {
      operation: "guest-rsvp.update",
      startedAt,
    });
  }
}
