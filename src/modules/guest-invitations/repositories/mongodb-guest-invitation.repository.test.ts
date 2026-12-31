import { ObjectId, type Db, type MongoClient } from "mongodb";
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CampaignProgress } from "@/app/(organizer)/app/invitations/campaigns/[campaignId]/_components/campaign-progress";
import { mapCampaignDto } from "@/modules/guest-invitations/guest-invitation.presentation";
import { GuestInvitationService } from "@/modules/guest-invitations/guest-invitation.service";
import type { OrganizerMembershipContext } from "@/modules/wedding/wedding.types";
import { MongoGuestInvitationRepository } from "@/modules/guest-invitations/repositories/mongodb-guest-invitation.repository";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));

const weddingId = new ObjectId();
const membershipId = new ObjectId();
const guestId = new ObjectId();
const now = new Date("2026-12-22T12:00:00Z");
const source = {
  _id: new ObjectId(),
  weddingId,
  campaignType: "RSVP_REMINDER",
  status: "FAILED",
  totalRecipients: 1,
  createdByMembershipId: membershipId,
  createdAt: now,
  updatedAt: now,
  startedAt: now,
  completedAt: now,
};

function cursor<T>(rows: T[]) {
  return {
    sort: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    toArray: vi.fn().mockResolvedValue(rows),
  };
}

function repositoryWith(
  collections: Record<string, unknown>,
  client = {} as MongoClient,
) {
  const database = {
    collection: vi.fn((name: string) => collections[name] ?? {}),
  } as unknown as Db;
  return new MongoGuestInvitationRepository(client, database);
}

function collectionFor<Key extends "_id" | "guestId", Row extends Record<Key, ObjectId> & {
  weddingId: ObjectId;
  status?: string;
  invitationStatus?: string;
}>(key: Key, rows: Row[]) {
  return {
    find: vi.fn((filter: Record<Key, { $in: ObjectId[] }> & {
      weddingId: ObjectId;
      status?: string;
      invitationStatus?: string;
    }) => cursor(rows.filter((row) =>
      row.weddingId.equals(filter.weddingId) &&
      filter[key].$in.some((id) => id.equals(row[key])) &&
      (filter.status === undefined || row.status === filter.status) &&
      (filter.invitationStatus === undefined || row.invitationStatus === filter.invitationStatus),
    ))),
  };
}

type FailureState = "recovered" | "answered" | "revoked" | "no email" |
  "removed assignment" | "deleted ceremony" | "removed guest" | "pending delivery" | "eligible";

function reminderSelection(states: FailureState[]) {
  const rows = states.map((state) => ({
    state,
    guestId: new ObjectId(),
    invitationId: new ObjectId(),
    eventId: new ObjectId(),
  }));
  const guests = collectionFor("_id", rows.map(({ state, guestId }) => ({
    _id: guestId,
    weddingId,
    displayName: { en: state },
    primaryContact: state === "no email" ? {} : { email: "test@example.com" },
    status: state === "removed guest" ? "REMOVED" : "ACTIVE",
  })));
  const guestInvitations = collectionFor("guestId", rows.map(({ state, guestId, invitationId }) => ({
    _id: invitationId,
    guestId,
    weddingId,
    status: state === "revoked" ? "REVOKED" : "ACTIVE",
  })));
  const guestEventInvitations = collectionFor("guestId", rows.map(({ state, guestId, eventId }) => ({
    guestId,
    eventId,
    weddingId,
    invitationStatus: state === "removed assignment" ? "REMOVED" : "ACTIVE",
    rsvpStatus: state === "answered" ? "ATTENDING" : "AWAITING_RESPONSE",
  })));
  const events = collectionFor("_id", rows.map(({ state, eventId }) => ({
    _id: eventId,
    weddingId,
    status: state === "deleted ceremony" ? "DELETED" : "ACTIVE",
  })));
  return { rows, guests, guestInvitations, guestEventInvitations, events };
}

const unavailableFailures: FailureState[] = [
  "recovered", "answered", "revoked", "no email", "removed assignment",
  "deleted ceremony", "removed guest", "pending delivery",
];

function reminderRetryFixture(states: FailureState[]) {
  const { rows, ...selection } = reminderSelection(states);
  const insertOne = vi.fn().mockResolvedValue({});
  const insertMany = vi.fn().mockResolvedValue({});
  const session = {
    withTransaction: vi.fn((callback: () => Promise<void>) => callback()),
    endSession: vi.fn().mockResolvedValue(undefined),
  };
  const repository = repositoryWith({
    ...selection,
    emailCampaigns: {
      findOne: vi.fn().mockResolvedValue({ ...source, status: "PARTIAL", totalRecipients: rows.length + 1 }),
      insertOne,
    },
    emailCampaignRecipients: {
      aggregate: vi.fn((pipeline: Array<{ $group?: unknown }>) =>
        pipeline.some((stage) => stage.$group)
          ? cursor([{ _id: "FAILED", count: rows.length }, { _id: "SENT", count: 1 }])
          : cursor(rows.filter((row) => row.state !== "recovered")),
      ),
      distinct: vi.fn().mockResolvedValue(rows.filter((row) => row.state === "pending delivery").map((row) => row.guestId)),
      countDocuments: vi.fn().mockResolvedValue(0),
      insertMany,
    },
  }, { startSession: () => session } as unknown as MongoClient);
  const mailer = { sendBatch: vi.fn() };
  const service = new GuestInvitationService({ repository, mailer, now: () => now });
  return { rows, service, insertOne, insertMany, mailer };
}

const membership: OrganizerMembershipContext = {
  id: membershipId.toHexString(),
  weddingId: weddingId.toHexString(),
  role: "ADMIN",
};

describe("RSVP reminder campaign recovery", () => {
  it("lists every pending reminder for the current wedding", async () => {
    const first = { _id: new ObjectId(), createdAt: now, pending: 2 };
    const second = { _id: new ObjectId(), createdAt: now, pending: 1 };
    const aggregate = vi.fn().mockReturnValue(cursor([first, second]));
    const repository = repositoryWith({ emailCampaigns: { aggregate } });

    await expect(repository.listPendingReminderCampaigns(weddingId.toHexString())).resolves.toEqual([
      { id: first._id.toHexString(), createdAt: now, pending: 2 },
      { id: second._id.toHexString(), createdAt: now, pending: 1 },
    ]);
    expect(aggregate).toHaveBeenCalledWith(expect.arrayContaining([
      { $match: { weddingId, campaignType: "RSVP_REMINDER", status: { $in: ["DRAFT", "SENDING", "PARTIAL"] } } },
      { $lookup: expect.objectContaining({
        from: "emailCampaignRecipients",
        pipeline: [{ $match: { weddingId, status: "PENDING" } }, { $count: "count" }],
      }) },
      { $unwind: "$pendingRecipients" },
    ]));
  });

  it("offers and creates a retry only for failures without a later successful reminder", async () => {
    const selection = reminderSelection(["eligible"]);
    const eligibleGuestId = selection.rows[0].guestId;
    const aggregate = vi.fn()
      .mockReturnValueOnce(cursor([{ _id: "FAILED", count: 1 }]))
      .mockReturnValueOnce(cursor([{ guestId: eligibleGuestId }]))
      .mockReturnValueOnce(cursor([{ guestId: eligibleGuestId }]))
      .mockReturnValueOnce(cursor([{ _id: "FAILED", count: 1 }]))
      .mockReturnValueOnce(cursor([]))
      .mockReturnValueOnce(cursor([]));
    const repository = repositoryWith({
      ...selection,
      emailCampaigns: { findOne: vi.fn().mockResolvedValue(source) },
      emailCampaignRecipients: { aggregate, distinct: vi.fn().mockResolvedValue([]) },
    });
    const retry = {
      id: new ObjectId().toHexString(),
      campaignType: "RSVP_REMINDER",
      status: "DRAFT",
      totalRecipients: 1,
      pending: 1,
      sent: 0,
      failed: 0,
      canRetryFailed: false,
      createdByMembershipId: membershipId.toHexString(),
      startedAt: null,
      completedAt: null,
      createdAt: now,
      updatedAt: now,
    } as const;
    const prepare = vi.spyOn(repository, "createCampaign").mockResolvedValue(retry);
    const tenant = weddingId.toHexString();
    const id = source._id.toHexString();
    const organizer = membershipId.toHexString();

    await expect(repository.getCampaign(tenant, id)).resolves.toMatchObject({ failed: 1, canRetryFailed: true });
    await expect(repository.createRetryCampaign(tenant, id, organizer, now)).resolves.toEqual(retry);
    expect(prepare).toHaveBeenCalledWith(expect.objectContaining({
      campaignType: "RSVP_REMINDER",
      guestIds: [eligibleGuestId.toHexString()],
      retryOfCampaignId: source._id,
    }));

    await expect(repository.getCampaign(tenant, id)).resolves.toMatchObject({ failed: 1, canRetryFailed: false });
    await expect(repository.createRetryCampaign(tenant, id, organizer, now)).resolves.toBeNull();
    expect(prepare).toHaveBeenCalledTimes(1);
    expect(aggregate).toHaveBeenCalledWith(expect.arrayContaining([
      { $match: expect.objectContaining({ weddingId, campaignId: source._id, status: "FAILED" }) },
      { $lookup: expect.objectContaining({
        localField: "guestId",
        foreignField: "guestId",
        let: { failedAt: { $ifNull: ["$lastAttemptAt", source.createdAt] } },
        pipeline: expect.arrayContaining([
          { $match: expect.objectContaining({ weddingId, status: "SENT", $expr: { $gte: ["$sentAt", "$$failedAt"] } }) },
          { $lookup: expect.objectContaining({ pipeline: [{ $match: { weddingId, campaignType: "RSVP_REMINDER" } }] }) },
        ]),
      }) },
      { $match: { "successfulReminders.0": { $exists: false } } },
    ]));
  });

  it("keeps historical failures visible and blocks a stale retry when everyone is recovered or unavailable", async () => {
    const { service, insertOne, insertMany, mailer } = reminderRetryFixture(unavailableFailures);
    const id = source._id.toHexString();
    const campaign = await service.getCampaign(membership, id);

    expect(campaign).toMatchObject({ failed: unavailableFailures.length, sent: 1, pending: 0, canRetryFailed: false });
    const markup = renderToStaticMarkup(createElement(CampaignProgress, {
      initialCampaign: mapCampaignDto(campaign),
      initialRecipients: [{
        id: new ObjectId().toHexString(),
        guestName: "Historical recipient",
        emailSnapshot: "test@example.com",
        status: "FAILED",
        attemptCount: 1,
        lastErrorMessage: "Original provider failure",
        sentAt: null,
      }],
      initialRecipientTotal: campaign.totalRecipients,
      initialRecipientPage: 1,
      recipientPageSize: 100,
      autoStart: false,
    }));
    expect(markup).toContain("Original provider failure");
    expect(markup).toContain("No failed recipients are available to retry");
    expect(markup).not.toContain("Retry failed recipients");

    await expect(service.retryFailed(membership, id)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(insertOne).not.toHaveBeenCalled();
    expect(insertMany).not.toHaveBeenCalled();
    expect(mailer.sendBatch).not.toHaveBeenCalled();
  });

  it("queues only the currently eligible failure in a mixed campaign", async () => {
    const { rows, service, insertMany, insertOne } = reminderRetryFixture([...unavailableFailures, "eligible"]);
    const id = source._id.toHexString();
    const guest = rows.find((row) => row.state === "eligible")!;

    await expect(service.getCampaign(membership, id)).resolves.toMatchObject({ canRetryFailed: true });
    await expect(service.retryFailed(membership, id)).resolves.toMatchObject({ totalRecipients: 1, pending: 1 });
    expect(insertOne).toHaveBeenCalledWith(expect.objectContaining({ retryOfCampaignId: source._id }), expect.anything());
    expect(insertMany).toHaveBeenCalledWith(
      [expect.objectContaining({ guestId: guest.guestId, status: "PENDING" })],
      expect.anything(),
    );
  });

  it("still prepares a new reminder for a recovered guest awaiting an RSVP", async () => {
    const { rows, service, insertMany, insertOne } = reminderRetryFixture(["recovered"]);
    const recovered = rows[0];

    await expect(service.createCampaign(membership, {
      guestIds: [recovered.guestId.toHexString()],
      campaignType: "RSVP_REMINDER",
    })).resolves.toMatchObject({ totalRecipients: 1, pending: 1 });
    expect(insertMany).toHaveBeenCalledWith(
      [expect.objectContaining({ guestId: recovered.guestId, status: "PENDING" })],
      expect.anything(),
    );
    expect(insertOne.mock.calls[0][0]).not.toHaveProperty("retryOfCampaignId");
  });

  it.each([
    { state: "already reminded", eligible: false, code: "REMINDER_ALREADY_SENT" },
    { state: "missing an email", eligible: true, code: "MISSING_EMAIL" },
  ])("skips a prepared retry if the guest is $state before sending", async ({ eligible, code }) => {
    const retryId = new ObjectId();
    const invitationId = new ObjectId();
    const eventId = new ObjectId();
    const recipientId = new ObjectId();
    const updateMany = vi.fn().mockResolvedValue({ modifiedCount: 1 });
    const findCampaign = vi.fn()
      .mockResolvedValueOnce({ ...source, _id: retryId, retryOfCampaignId: source._id, status: "DRAFT" })
      .mockResolvedValueOnce(source);
    const repository = repositoryWith({
      weddings: { findOne: vi.fn().mockResolvedValue({ _id: weddingId }) },
      emailCampaigns: { findOne: findCampaign },
      emailCampaignRecipients: {
        find: vi.fn().mockReturnValue(cursor([{
          _id: recipientId, weddingId, guestId, guestInvitationId: invitationId,
        }])),
        aggregate: vi.fn().mockReturnValue(cursor(eligible ? [{ guestId }] : [])),
        updateMany,
      },
      guests: { find: vi.fn().mockReturnValue(cursor([{ _id: guestId, primaryContact: {} }])) },
      guestInvitations: { find: vi.fn().mockReturnValue(cursor([{ _id: invitationId }])) },
      guestEventInvitations: { find: vi.fn().mockReturnValue(cursor([{ guestId, eventId, rsvpStatus: "AWAITING_RESPONSE" }])) },
      events: { find: vi.fn().mockReturnValue(cursor([{
        _id: eventId,
        title: { en: "Reception" },
        startAt: now,
        endAt: now,
        venue: { name: {}, address: {} },
        dressCode: {},
      }])) },
    });

    await expect(repository.getPendingEmailContexts(
      weddingId.toHexString(),
      retryId.toHexString(),
      10,
    )).resolves.toEqual([]);
    expect(updateMany).toHaveBeenCalledWith(
      { _id: { $in: [recipientId] }, status: "PENDING" },
      expect.objectContaining({ $set: expect.objectContaining({ lastErrorCode: code }) }),
    );
  });
});
