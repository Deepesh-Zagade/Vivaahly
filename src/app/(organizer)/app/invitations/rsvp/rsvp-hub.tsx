"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { InvitationWorkspaceTabs } from "@/app/(organizer)/app/invitations/_components/invitation-workspace-tabs";
import { ResponsiveDirectoryFilters } from "@/app/(organizer)/app/invitations/_components/responsive-directory-filters";
import { LoadingSpinner } from "@/components/loading-spinner";
import { UiIcon } from "@/components/ui-icon";
import { formatEventDay } from "@/modules/events/event.presentation";
import type { PendingReminderCampaign } from "@/modules/guest-invitations/guest-invitation.types";
import { paginationItems } from "@/modules/guests/guest.pagination";
import { GUEST_TAG_LABELS, type GuestTag, type GuestType } from "@/modules/guests/guest.types";
import type { RsvpEventSummary, RsvpGuestRow, RsvpListQuery, RsvpStatus, RsvpSummary } from "@/modules/rsvp/rsvp.types";
import { fetchWithTimeout } from "@/shared/http/fetch-with-timeout";

export type SerializedRsvpRow = Omit<RsvpGuestRow, "lastRespondedAt" | "responses"> & {
  lastRespondedAt: string | null;
  responses: Array<Omit<RsvpGuestRow["responses"][number], "startAt" | "endAt" | "respondedAt"> & {
    startAt: string;
    endAt: string;
    respondedAt: string | null;
  }>;
};

export type SerializedRsvpEventSummary = Omit<RsvpEventSummary, "startAt"> & { startAt: string };

type Props = {
  pendingReminderCampaigns: Array<Omit<PendingReminderCampaign, "createdAt"> & { createdAt: string }>;
  rows: SerializedRsvpRow[];
  events: SerializedRsvpEventSummary[];
  summary: RsvpSummary;
  eligibleReminderGuestIds: string[];
  query: RsvpListQuery;
  total: number;
  page: number;
  pageCount: number;
  timezone: string;
};

const statusLabels: Record<RsvpStatus, string> = {
  AWAITING_RESPONSE: "Awaiting response",
  ATTENDING: "Attending",
  NOT_ATTENDING: "Not attending",
};

function href(query: RsvpListQuery, overrides: Partial<RsvpListQuery> = {}) {
  const next = { ...query, ...overrides };
  const parameters = new URLSearchParams();
  if (next.q) parameters.set("q", next.q);
  if (next.status) parameters.set("status", next.status);
  if (next.guestType) parameters.set("guestType", next.guestType);
  if (next.eventId) parameters.set("eventId", next.eventId);
  if (next.page > 1) parameters.set("page", String(next.page));
  if (next.pageSize !== 10) parameters.set("pageSize", String(next.pageSize));
  return parameters.size ? `/app/invitations/rsvp?${parameters}` : "/app/invitations/rsvp";
}

export function RsvpHub(props: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [dialogOpen, setDialogOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filters, setFilters] = useState({
    q: props.query.q ?? "",
    status: props.query.status ?? "",
    guestType: props.query.guestType ?? "",
    eventId: props.query.eventId ?? "",
  });
  const selectionRef = useRef<HTMLInputElement>(null);
  const eligible = useMemo(() => new Set(props.eligibleReminderGuestIds), [props.eligibleReminderGuestIds]);
  const pageEligible = props.rows.filter((row) => eligible.has(row.guestId));
  const pageSelected = pageEligible.filter((row) => selected.has(row.guestId)).length;
  const allPageSelected = Boolean(pageEligible.length) && pageSelected === pageEligible.length;
  const selectedRows = props.rows.filter((row) => selected.has(row.guestId));
  const unansweredSelected = selectedRows.reduce((total, row) => total + row.awaitingCount, 0);

  useEffect(() => {
    if (selectionRef.current) selectionRef.current.indeterminate = pageSelected > 0 && !allPageSelected;
  }, [allPageSelected, pageSelected]);

  function navigate(nextHref: string) {
    setSelected(new Set());
    startTransition(() => router.push(nextHref, { scroll: false }));
  }

  function submitFilters() {
    navigate(href(props.query, {
      q: filters.q.trim() || undefined,
      status: (filters.status || undefined) as RsvpStatus | undefined,
      guestType: (filters.guestType || undefined) as GuestType | undefined,
      eventId: filters.eventId || undefined,
      page: 1,
    }));
  }

  function selectCeremony(eventId?: string) {
    setFilters((current) => ({ ...current, eventId: eventId ?? "" }));
    navigate(href(props.query, { eventId, page: 1 }));
  }

  function resetFilters() {
    setFilters({ q: "", status: "", guestType: "", eventId: "" });
    navigate("/app/invitations/rsvp");
  }

  function toggleGuest(guestId: string) {
    if (!eligible.has(guestId)) return;
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(guestId)) next.delete(guestId);
      else next.add(guestId);
      return next;
    });
  }

  function togglePage() {
    setSelected((current) => {
      const next = new Set(current);
      for (const row of pageEligible) {
        if (allPageSelected) next.delete(row.guestId);
        else next.add(row.guestId);
      }
      return next;
    });
  }

  async function sendReminder() {
    setSending(true);
    setError(null);
    try {
      const response = await fetchWithTimeout("/api/v1/email-campaigns", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ campaignType: "RSVP_REMINDER", guestIds: [...selected] }),
      });
      const body = (await response.json()) as { data?: { campaign?: { id: string } }; error?: { message?: string } };
      if (!response.ok || !body.data?.campaign) {
        setError(body.error?.message ?? "We couldn't prepare these RSVP reminders.");
        return;
      }
      router.push(`/app/invitations/campaigns/${body.data.campaign.id}?start=1`);
    } catch {
      setError("We couldn't reach Vivaahly. Please try again.");
    } finally {
      setSending(false);
    }
  }

  const respondedPercent = props.summary.totalCeremonyResponses
    ? Math.round((props.summary.responsesLogged / props.summary.totalCeremonyResponses) * 100)
    : 0;
  const selectedEvent = props.events.find((event) => event.eventId === props.query.eventId);

  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-5 sm:px-6 lg:px-8 lg:py-7">
      <header className="flex flex-col justify-between gap-4 md:flex-row md:items-start">
        <div>
          <h1 className="font-headline-lg text-4xl font-normal tracking-tight text-primary sm:text-5xl">RSVP Responses</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-on-surface-variant sm:text-base">Track each guest or family across only the ceremonies included in their invitation.</p>
        </div>
        <InvitationWorkspaceTabs active="rsvp" />
      </header>

      {notice ? <FloatingNotice message={notice} onClose={() => setNotice(null)} /> : null}

      {props.pendingReminderCampaigns.length ? (
        <section aria-labelledby="pending-reminder-campaigns" className="mt-6 rounded-2xl border border-primary/15 bg-primary-fixed/25 p-4 sm:px-5">
          <h2 id="pending-reminder-campaigns" className="text-sm font-semibold text-primary">Pending RSVP reminder campaigns</h2>
          <ul className="mt-2 divide-y divide-outline-variant/70">
            {props.pendingReminderCampaigns.map((campaign) => (
              <li key={campaign.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2">
                <span className="text-sm text-on-surface-variant">
                  {formatActivity(campaign.createdAt, props.timezone)} · {campaign.pending} pending
                </span>
                <Link
                  href={"/app/invitations/campaigns/" + campaign.id}
                  aria-label={"Resume reminder campaign from " + formatActivity(campaign.createdAt, props.timezone) + " with " + campaign.pending + " pending"}
                  className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-primary px-3 text-sm font-semibold text-on-primary hover:bg-primary-container"
                >
                  Resume reminder campaign <UiIcon name="arrow-right" className="h-4 w-4" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-label="Overall RSVP progress" className="mt-6 rounded-2xl border border-outline-variant/60 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-secondary">Overall RSVP progress</p>
            <p className="mt-1 font-headline-lg text-3xl text-primary"><strong>{props.summary.responsesLogged}</strong> of {props.summary.totalCeremonyResponses} ceremony responses received</p>
          </div>
          <p className="text-sm font-semibold text-primary">{respondedPercent}% complete</p>
        </div>
        <div className="mt-4 flex h-3 overflow-hidden rounded-full bg-surface-container-high" aria-label={`${props.summary.attendingResponses} attending, ${props.summary.notAttendingResponses} not attending, ${props.summary.awaitingResponse} awaiting response`}>
          <span className="bg-emerald-600" style={{ width: `${percent(props.summary.attendingResponses, props.summary.totalCeremonyResponses)}%` }} />
          <span className="bg-secondary" style={{ width: `${percent(props.summary.notAttendingResponses, props.summary.totalCeremonyResponses)}%` }} />
          <span className="bg-outline-variant" style={{ width: `${percent(props.summary.awaitingResponse, props.summary.totalCeremonyResponses)}%` }} />
        </div>
        <div className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
          <Metric label="Attending responses" value={props.summary.attendingResponses} dot="bg-emerald-600" />
          <Metric label="Not attending" value={props.summary.notAttendingResponses} dot="bg-secondary" />
          <Metric label="Awaiting response" value={props.summary.awaitingResponse} dot="bg-outline-variant" />
        </div>
      </section>

      <HeadcountBoard
        events={props.events}
        selectedEventId={props.query.eventId}
        timezone={props.timezone}
        onSelect={selectCeremony}
      />

      <section id="rsvp-directory" className="mt-6 overflow-hidden rounded-2xl border border-outline-variant/60 bg-white shadow-sm" aria-busy={pending}>
        {selectedEvent ? (
          <div className="flex items-center justify-between gap-3 border-b border-primary/25 bg-primary-fixed/70 px-4 py-2.5 text-sm text-primary">
            <span><strong>Ceremony:</strong> {selectedEvent.title.en}</span>
            <button type="button" className="font-semibold underline-offset-2 hover:underline" onClick={() => selectCeremony()}>Clear</button>
          </div>
        ) : null}
        <ResponsiveDirectoryFilters
          title="Filter RSVP responses"
          search={{ value: filters.q, onChange: (value) => setFilters((current) => ({ ...current, q: value })), placeholder: "Search guest, family, or email" }}
          fields={[
            { label: "Response status", value: filters.status, onChange: (value) => setFilters((current) => ({ ...current, status: value })), options: [{ value: "", label: "All statuses" }, ...Object.entries(statusLabels).map(([value, label]) => ({ value, label }))] },
            { label: "Guest type", value: filters.guestType, onChange: (value) => setFilters((current) => ({ ...current, guestType: value })), options: [{ value: "", label: "All guest types" }, { value: "INDIVIDUAL", label: "Individuals" }, { value: "FAMILY", label: "Families" }] },
            { label: "Ceremony", value: filters.eventId, onChange: (value) => setFilters((current) => ({ ...current, eventId: value })), options: [{ value: "", label: "All ceremonies" }, ...props.events.map((event) => ({ value: event.eventId, label: event.title.en }))] },
          ]}
          pending={pending}
          onApply={submitFilters}
          onClear={resetFilters}
        />

        {props.rows.length || pending ? (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[920px] border-collapse text-left">
                <thead className="bg-surface-container-low text-[10px] font-semibold uppercase tracking-wider text-on-surface-variant"><tr><th className="w-12 px-4 py-3"><input ref={selectionRef} type="checkbox" aria-label="Select eligible guests on this page" checked={allPageSelected} disabled={!pageEligible.length} onChange={togglePage} /></th><th className="px-3 py-3">Guest or family</th><th className="px-3 py-3">Response progress</th><th className="px-3 py-3">Ceremony breakdown</th><th className="px-3 py-3">Last activity</th><th className="w-20 px-3 py-3 text-center">View</th></tr></thead>
                <tbody>{pending ? Array.from({ length: 5 }, (_, index) => <RsvpRowSkeleton key={index} />) : props.rows.map((row) => <DirectoryRow key={row.guestId} row={row} selected={selected.has(row.guestId)} selectable={eligible.has(row.guestId)} onToggle={() => toggleGuest(row.guestId)} returnTo={href(props.query)} />)}</tbody>
              </table>
            </div>
            <div className="divide-y divide-outline-variant/60 md:hidden">{pending ? Array.from({ length: 5 }, (_, index) => <RsvpCardSkeleton key={index} />) : props.rows.map((row) => <MobileRow key={row.guestId} row={row} selected={selected.has(row.guestId)} selectable={eligible.has(row.guestId)} onToggle={() => toggleGuest(row.guestId)} returnTo={href(props.query)} />)}</div>
            {!pending ? <Pagination query={props.query} page={props.page} pageCount={props.pageCount} total={props.total} navigate={navigate} pending={pending} /> : null}
          </>
        ) : <EmptyState filtered={Boolean(props.query.q || props.query.status || props.query.guestType || props.query.eventId)} onClear={resetFilters} />}
      </section>

      {selected.size ? <div className="fixed inset-x-4 bottom-4 z-30 mx-auto flex max-w-3xl flex-col gap-3 rounded-2xl bg-on-surface px-4 py-3 text-white shadow-2xl sm:flex-row sm:items-center sm:justify-between"><div><p className="text-sm font-semibold">{selected.size} {selected.size === 1 ? "guest/family" : "guests/families"} selected</p><p className="text-xs text-white/70">{unansweredSelected} ceremony {unansweredSelected === 1 ? "response" : "responses"} awaiting</p></div><div className="flex items-center gap-2"><button type="button" onClick={() => setSelected(new Set())} className="min-h-9 px-3 text-xs font-semibold text-white/80">Clear</button><button type="button" onClick={() => setDialogOpen(true)} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-white px-4 text-sm font-semibold text-primary"><UiIcon name="mail-out" className="h-4 w-4" />Review RSVP reminder</button></div></div> : null}

      <ReminderDialog
        open={dialogOpen}
        recipients={selected.size}
        awaiting={unansweredSelected}
        pending={sending}
        error={error}
        onClose={() => {
          setDialogOpen(false);
          setError(null);
        }}
        onSend={sendReminder}
      />
    </main>
  );
}

function percent(value: number, total: number) { return total ? (value / total) * 100 : 0; }

function Metric({ label, value, dot }: { label: string; value: number; dot: string }) {
  return <div className="flex items-center justify-between rounded-xl bg-surface-container-low px-3.5 py-3"><span className="flex items-center gap-2 text-on-surface-variant"><span className={`h-2.5 w-2.5 rounded-full ${dot}`} />{label}</span><strong className="text-lg text-on-surface">{value}</strong></div>;
}

function HeadcountBoard({ events, selectedEventId, timezone, onSelect }: { events: SerializedRsvpEventSummary[]; selectedEventId?: string; timezone: string; onSelect: (eventId: string | undefined) => void }) {
  const trackRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    let frame = 0;
    let pendingDelta = 0;
    const onWheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
      const canMove = event.deltaY < 0 ? track.scrollLeft > 0 : track.scrollLeft + track.clientWidth < track.scrollWidth - 1;
      if (!canMove) return;
      event.preventDefault();
      pendingDelta += event.deltaY;
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        track.scrollLeft += pendingDelta;
        pendingDelta = 0;
        frame = 0;
      });
    };
    track.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      track.removeEventListener("wheel", onWheel);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    if (!selectedEventId || !trackRef.current) return;
    const selectedCard = trackRef.current.querySelector<HTMLElement>(`[data-event-id="${selectedEventId}"]`);
    selectedCard?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
  }, [selectedEventId]);

  return (
    <section className="mt-7">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-headline-lg text-2xl text-primary">Expected headcount board</h2>
        <span className="rounded-full bg-surface-container-high px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-on-surface-variant">{events.length} {events.length === 1 ? "ceremony" : "ceremonies"}</span>
      </div>
      <p className="mt-1 text-xs leading-5 text-on-surface-variant">Live RSVP headcounts for every ceremony. Select a card to filter the directory below.</p>
      <div
        ref={trackRef}
        className="mt-3 grid grid-flow-col auto-cols-[88%] gap-3 overflow-x-auto pb-3 [scrollbar-color:var(--color-primary)_transparent] [scrollbar-width:thin] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:auto-cols-[calc(50%_-_0.375rem)] lg:auto-cols-[calc(22.222%_-_10.667px)] [&::-webkit-scrollbar]:h-2 [&::-webkit-scrollbar-button]:hidden [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-primary [&::-webkit-scrollbar-track]:bg-transparent"
        tabIndex={0}
        role="group"
        aria-label="Ceremony headcount filters"
      >
        {events.map((event, index) => {
          const active = selectedEventId === event.eventId;
          const progress = percent(event.responsesLogged, event.totalInvitations);
          return (
            <button key={event.eventId} data-event-id={event.eventId} type="button" aria-pressed={active} onClick={() => onSelect(active ? undefined : event.eventId)} className={`group relative flex flex-col rounded-2xl p-3 text-left outline-none transition-all ${active ? "border-2 border-primary bg-primary-fixed/60 shadow-md ring-2 ring-primary/10" : "border border-outline-variant/60 bg-white shadow-sm hover:border-primary/35 hover:bg-surface-container-low hover:shadow-md focus-visible:ring-2 focus-visible:ring-primary"}`}>
              <div>
                <div className="flex items-start justify-between gap-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-secondary">{formatEventDay(new Date(event.startAt), timezone)}</p>
                  {active ? <span className="inline-flex h-5 shrink-0 items-center justify-center rounded-full bg-primary px-2 text-[9px] font-bold uppercase leading-none tracking-wide text-on-primary">Selected</span> : <span className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${["bg-secondary", "bg-primary", "bg-amber-700", "bg-emerald-700"][index % 4]}`} />}
                </div>
                <h3 className="mt-1 line-clamp-2 text-sm font-semibold leading-5 text-on-surface transition-colors group-hover:text-primary">{event.title.en}</h3>
              </div>
              <div className="mt-3 space-y-1.5">
                <div className="flex items-baseline justify-between gap-2"><span className="text-[11px] font-medium text-on-surface-variant">Expected</span><span><strong className="font-headline-lg text-3xl text-primary">{event.expectedAttendees}</strong><span className="ml-1 text-[10px] text-on-surface-variant">pax</span></span></div>
                <div className="h-1.5 overflow-hidden rounded-full bg-surface-container-high"><span className="block h-full rounded-full bg-primary" style={{ width: `${progress}%` }} /></div>
                <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 text-[10px] leading-4 text-on-surface-variant"><span><strong className="text-on-surface">{event.responsesLogged}</strong> of {event.totalInvitations} responded</span><span className="text-right font-medium text-secondary"><strong>{event.awaitingResponse}</strong> awaiting</span></div>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function DirectoryRow({ row, selected, selectable, onToggle, returnTo }: { row: SerializedRsvpRow; selected: boolean; selectable: boolean; onToggle: () => void; returnTo: string }) {
  const router = useRouter();
  const detailHref = `/app/invitations/rsvp/${row.guestId}?returnTo=${encodeURIComponent(returnTo)}`;
  return <tr tabIndex={0} onClick={() => router.push(detailHref)} onKeyDown={(event) => { if (event.target !== event.currentTarget) return; if (event.key === "Enter" || event.key === " ") { event.preventDefault(); router.push(detailHref); } }} className={`cursor-pointer border-t border-outline-variant/60 align-top outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary ${selected ? "bg-primary-fixed/25" : "hover:bg-surface-container-low/60"}`}><td className="px-4 py-4"><input type="checkbox" checked={selected} disabled={!selectable} onClick={(event) => event.stopPropagation()} onChange={onToggle} aria-label={`Select ${row.displayName.en} for an RSVP reminder`} /></td><td className="px-3 py-4"><p className="font-semibold text-on-surface">{row.displayName.en}</p><div className="mt-1 flex max-w-64 flex-wrap gap-1"><span className="rounded-full bg-surface-container-high px-2 py-0.5 text-[10px] font-semibold uppercase">{row.guestType === "FAMILY" ? "Family" : "Individual"}</span>{row.tags.map((tag) => <GuestTagChip key={tag} tag={tag} />)}</div></td><td className="px-3 py-4"><p className="font-semibold text-on-surface">{row.answeredCount} of {row.responses.length} ceremonies answered</p>{row.awaitingCount ? <p className="mt-1 text-xs font-medium text-secondary">{row.awaitingCount} awaiting response</p> : <p className="mt-1 text-xs text-emerald-700">All responses received</p>}</td><td className="max-w-sm px-3 py-4"><div className="flex flex-wrap gap-1.5">{row.responses.map((response) => <ResponseChip key={response.eventId} title={response.eventTitle.en} status={response.status} count={response.attendeeCount} />)}</div></td><td className="px-3 py-4 text-sm text-on-surface-variant">{row.lastRespondedAt ? formatActivity(row.lastRespondedAt) : "No response yet"}</td><td className="px-3 py-4 text-center"><Link href={detailHref} onClick={(event) => event.stopPropagation()} aria-label={`View RSVP details for ${row.displayName.en}`} className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-primary hover:bg-primary-fixed"><UiIcon name="eye" className="h-4 w-4" /></Link></td></tr>;
}

function GuestTagChip({ tag }: { tag: GuestTag }) {
  const tone = tag === "VIP" ? "bg-amber-100 text-amber-900" : tag === "BRIDE_SIDE" ? "bg-rose-50 text-rose-800" : tag === "GROOM_SIDE" ? "bg-emerald-50 text-emerald-800" : "bg-primary-fixed/60 text-primary";
  return <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${tone}`}>{GUEST_TAG_LABELS[tag]}</span>;
}

function MobileRow({ row, selected, selectable, onToggle, returnTo }: { row: SerializedRsvpRow; selected: boolean; selectable: boolean; onToggle: () => void; returnTo: string }) {
  return <article className={`p-4 ${selected ? "bg-primary-fixed/25" : ""}`}><div className="flex items-start gap-3"><input className="mt-1" type="checkbox" checked={selected} disabled={!selectable} onChange={onToggle} aria-label={`Select ${row.displayName.en} for an RSVP reminder`} /><div className="min-w-0 flex-1"><div className="flex items-start justify-between gap-2"><div><h3 className="font-semibold text-on-surface">{row.displayName.en}</h3><div className="mt-1 flex flex-wrap gap-1"><span className="rounded-full bg-surface-container-high px-2 py-0.5 text-[10px] font-semibold uppercase">{row.guestType === "FAMILY" ? "Family" : "Individual"}</span>{row.tags.map((tag) => <GuestTagChip key={tag} tag={tag} />)}</div></div><Link href={`/app/invitations/rsvp/${row.guestId}?returnTo=${encodeURIComponent(returnTo)}`} aria-label={`View RSVP details for ${row.displayName.en}`} className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-primary"><UiIcon name="eye" className="h-4 w-4" /></Link></div><p className="mt-3 text-sm font-semibold">{row.answeredCount} of {row.responses.length} ceremonies answered</p><div className="mt-2 flex flex-wrap gap-1.5">{row.responses.map((response) => <ResponseChip key={response.eventId} title={response.eventTitle.en} status={response.status} count={response.attendeeCount} />)}</div></div></div></article>;
}

function RsvpRowSkeleton() {
  return <tr className="animate-pulse border-t border-outline-variant/60"><td className="px-4 py-5"><span className="block h-4 w-4 rounded bg-surface-container-high" /></td><td className="px-3 py-5"><SkeletonLine width="w-36" /><SkeletonLine width="w-24" /></td><td className="px-3 py-5"><SkeletonLine width="w-44" /><SkeletonLine width="w-28" /></td><td className="px-3 py-5"><div className="flex gap-2"><span className="h-7 w-28 rounded-lg bg-surface-container-high" /><span className="h-7 w-24 rounded-lg bg-surface-container-high" /></div></td><td className="px-3 py-5"><SkeletonLine width="w-24" /></td><td className="px-3 py-5"><span className="mx-auto block h-8 w-8 rounded-lg bg-surface-container-high" /></td></tr>;
}

function RsvpCardSkeleton() {
  return <div className="animate-pulse p-4"><div className="flex items-start gap-3"><span className="h-4 w-4 rounded bg-surface-container-high" /><div className="flex-1"><SkeletonLine width="w-40" /><SkeletonLine width="w-24" /><div className="mt-4 flex gap-2"><span className="h-7 w-28 rounded-lg bg-surface-container-high" /><span className="h-7 w-24 rounded-lg bg-surface-container-high" /></div></div></div></div>;
}

function SkeletonLine({ width }: { width: string }) {
  return <span className={`mb-2 block h-3 rounded bg-surface-container-high ${width}`} />;
}

function ResponseChip({ title, status, count }: { title: string; status: RsvpStatus; count: number | null }) {
  const classes = status === "ATTENDING" ? "bg-emerald-50 text-emerald-800" : status === "NOT_ATTENDING" ? "bg-surface-container-high text-outline line-through" : "bg-secondary-fixed text-secondary";
  const suffix = status === "ATTENDING" ? ` (${count ?? 0})` : status === "NOT_ATTENDING" ? " · Not attending" : " · Awaiting";
  return <span className={`rounded-lg px-2 py-1 text-[11px] ${classes}`}>{title}{suffix}</span>;
}

function formatActivity(value: string, timeZone?: string) {
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone }).format(new Date(value));
}

function Pagination({ query, page, pageCount, total, navigate, pending }: { query: RsvpListQuery; page: number; pageCount: number; total: number; navigate: (href: string) => void; pending: boolean }) {
  if (!total) return null;
  const first = (page - 1) * query.pageSize + 1;
  const last = Math.min(page * query.pageSize, total);
  return <nav aria-label="RSVP directory pagination" className="flex flex-col gap-3 border-t border-outline-variant/60 bg-surface-container-low/50 px-4 py-3 lg:flex-row lg:items-center lg:justify-between"><div className="flex flex-wrap items-center gap-3"><p className="text-xs text-on-surface-variant">Showing <strong>{first}–{last}</strong> of <strong>{total}</strong></p><label className="flex items-center gap-2 text-xs text-on-surface-variant">Rows per page<select value={query.pageSize} disabled={pending} onChange={(event) => navigate(href(query, { page: 1, pageSize: Number(event.target.value) }))} className="min-h-9 rounded-lg border border-outline-variant bg-white px-2 text-sm">{[10, 50, 100].map((size) => <option key={size}>{size}</option>)}</select></label></div>{pageCount > 1 ? <div className="flex items-center gap-1"><PageButton label="Previous" disabled={page <= 1 || pending} onClick={() => navigate(href(query, { page: page - 1 }))} />{paginationItems(page, pageCount).map((item) => typeof item === "number" ? <button key={item} type="button" disabled={pending} aria-current={item === page ? "page" : undefined} onClick={() => navigate(href(query, { page: item }))} className={`h-9 min-w-9 rounded-lg px-2 text-sm font-semibold ${item === page ? "bg-primary text-on-primary" : "hover:bg-white"}`}>{item}</button> : <span key={item} className="px-1 text-outline">…</span>)}<PageButton label="Next" disabled={page >= pageCount || pending} onClick={() => navigate(href(query, { page: page + 1 }))} /></div> : null}</nav>;
}

function PageButton({ label, disabled, onClick }: { label: string; disabled: boolean; onClick: () => void }) { return <button type="button" disabled={disabled} onClick={onClick} className="min-h-9 rounded-lg px-3 text-xs font-semibold text-on-surface disabled:text-outline hover:bg-white">{label}</button>; }

function EmptyState({ filtered, onClear }: { filtered: boolean; onClear: () => void }) {
  return <div className="flex flex-col items-center px-5 py-16 text-center"><span className="flex h-12 w-12 items-center justify-center rounded-full bg-primary-fixed text-primary"><UiIcon name="clipboard-check" /></span><h2 className="mt-4 font-headline-lg text-2xl text-primary">{filtered ? "No RSVP records match these filters" : "No ceremony responses yet"}</h2><p className="mt-2 max-w-md text-sm leading-6 text-on-surface-variant">{filtered ? "Clear the current filters to return to the complete RSVP directory." : "Responses will appear here after invited guests answer their ceremony RSVPs."}</p>{filtered ? <button type="button" onClick={onClear} className="mt-5 min-h-10 rounded-xl bg-primary px-5 text-sm font-semibold text-on-primary">Clear filters</button> : null}</div>;
}

function ReminderDialog({
  open,
  recipients,
  awaiting,
  pending,
  error,
  onClose,
  onSend,
}: {
  open: boolean;
  recipients: number;
  awaiting: number;
  pending: boolean;
  error: string | null;
  onClose: () => void;
  onSend: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (open && dialog && !dialog.open) dialog.showModal();
  }, [open]);

  function close() {
    if (!pending) dialogRef.current?.close();
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="reminder-title"
      aria-describedby="reminder-description"
      onClose={onClose}
      onCancel={(event) => { if (pending) event.preventDefault(); }}
      onClick={(event) => { if (event.target === event.currentTarget) close(); }}
      className="m-auto max-h-[calc(100svh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-2xl border-0 bg-white p-0 text-on-surface shadow-2xl backdrop:bg-on-surface/45 backdrop:backdrop-blur-sm"
    >
      <div className="p-4 sm:p-5">
        <header className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-fixed text-primary">
            <UiIcon name="mail-out" className="h-4 w-4" />
          </span>
          <h2 id="reminder-title" className="flex-1 text-base font-semibold leading-tight">
            Review RSVP reminder
          </h2>
          <button
            type="button"
            onClick={close}
            disabled={pending}
            aria-label="Close reminder review"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-on-surface-variant hover:bg-surface-container disabled:opacity-60"
          >
            <UiIcon name="close" className="h-4 w-4" />
          </button>
        </header>

        <dl className="mt-3 space-y-1.5 rounded-xl bg-surface-container-low p-3.5 text-sm leading-5">
          <div className="flex flex-wrap justify-between gap-x-3 gap-y-0.5">
            <dt className="text-on-surface-variant">Selected recipients</dt>
            <dd className="font-semibold tabular-nums">
              {recipients} {recipients === 1 ? "guest or family" : "guests or families"} selected
            </dd>
          </div>
          <div className="flex flex-wrap justify-between gap-x-3 gap-y-0.5">
            <dt className="text-on-surface-variant">Unanswered ceremonies</dt>
            <dd className="font-semibold tabular-nums text-secondary">
              {awaiting} ceremony {awaiting === 1 ? "RSVP" : "RSVPs"} pending
            </dd>
          </div>
        </dl>

        <p id="reminder-description" className="mt-4 text-sm leading-6 text-on-surface-variant">
          Each selected guest or family receives one reminder email for{" "}
          <strong className="font-semibold text-on-surface">
            all their active ceremonies that still need an RSVP.
          </strong>
        </p>
        {error ? (
          <p role="alert" className="mt-4 rounded-xl bg-error-container p-3 text-sm text-on-error-container">
            {error}
          </p>
        ) : null}

        <footer className="mt-5 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            disabled={pending}
            onClick={close}
            className="min-h-10 rounded-xl bg-surface-container px-4 text-sm font-medium text-on-surface hover:bg-surface-container-high disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={onSend}
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-on-primary hover:bg-primary-container disabled:opacity-60"
          >
            {pending ? <LoadingSpinner className="h-4 w-4" /> : <UiIcon name="send" className="h-4 w-4" />}
            {pending ? "Preparing…" : "Send RSVP reminder"}
          </button>
        </footer>
      </div>
    </dialog>
  );
}

function FloatingNotice({ message, onClose }: { message: string; onClose: () => void }) { return <div className="fixed right-4 top-20 z-40 flex max-w-md items-start gap-3 rounded-2xl border border-emerald-200 bg-white p-4 text-sm text-emerald-900 shadow-xl"><UiIcon name="check-circle" className="mt-0.5 h-4 w-4 shrink-0" /><span>{message}</span><button type="button" onClick={onClose} aria-label="Dismiss message"><UiIcon name="close" className="h-4 w-4" /></button></div>; }
