"use client";

import { type FormEvent, useRef, useState } from "react";
import { Brand } from "@/components/brand";
import { LoadingSpinner } from "@/components/loading-spinner";
import { UiIcon } from "@/components/ui-icon";
import type { GuestType } from "@/modules/guests/guest.types";
import { familyHeadcountError, type GuestRsvpDraft, pendingRsvpDrafts } from "@/modules/rsvp/guest-rsvp-drafts";
import type { RsvpStatus } from "@/modules/rsvp/rsvp.types";
import { fetchWithTimeout } from "@/shared/http/fetch-with-timeout";
import styles from "./guest-rsvp.module.css";

type EventItem = {
  id: string;
  title: string;
  dateKey: string;
  dateLabel: string;
  timeLabel: string;
  venue?: string;
  address?: string;
  dressCode?: string;
  status: RsvpStatus;
  attendeeCount: number | null;
};

type Props = {
  accessKey: string;
  guestType: GuestType;
  guestName: string;
  greetingName: string;
  coupleName: string;
  weddingDate: string;
  weddingCity: string;
  events: EventItem[];
};

const attendingTone = "border-emerald-700/45 bg-emerald-50 text-emerald-900";
const declinedTone = "border-secondary/45 bg-secondary-fixed/60 text-on-secondary-fixed-variant";
const headcountReviewThreshold = 20;

export function GuestRsvp({
  accessKey, guestType, guestName, greetingName, coupleName, weddingDate, weddingCity, events,
}: Props) {
  const [saved, setSaved] = useState<Record<string, GuestRsvpDraft>>(() => Object.fromEntries(
    events.map((event) => [event.id, {
      status: event.status === "AWAITING_RESPONSE" ? null : event.status,
      attendeeCount: event.status === "ATTENDING" && event.attendeeCount !== null ? String(event.attendeeCount) : "",
    }]),
  ));
  const [drafts, setDrafts] = useState(saved);
  const [view, setView] = useState<"invitation" | "rsvp" | "saved">("invitation");
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const changes = pendingRsvpDrafts(drafts, saved);
  const changedIds = new Set(changes.map(({ eventId }) => eventId));
  const savedCount = events.filter(({ id }) => saved[id].status !== null).length;
  const chosenCount = events.filter(({ id }) => drafts[id].status !== null).length;
  const awaiting = events.length - savedCount;
  const rsvpLabel = savedCount ? "Update RSVP" : "RSVP";

  function showView(next: typeof view) {
    setView(next);
    requestAnimationFrame(() => {
      window.scrollTo({ top: 0 });
      heading.current?.focus({ preventScroll: true });
    });
  }

  function updateDraft(id: string, next: Partial<GuestRsvpDraft>) {
    setDrafts((current) => ({ ...current, [id]: { ...current[id], ...next } }));
    setErrors((current) => ({ ...current, [id]: "" }));
    setSaveMessage(null);
  }

  function undoChoice(id: string) {
    updateDraft(id, saved[id]);
    const choiceId = (saved[id].status === "NOT_ATTENDING" ? "decline-" : "attend-") + id;
    document.getElementById(choiceId)?.focus({ preventScroll: true });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !changes.length) return;
    setSaveMessage(null);

    const validationErrors: Record<string, string> = {};
    for (const { eventId, draft } of changes) {
      if (guestType !== "FAMILY" || draft.status !== "ATTENDING") continue;
      const error = familyHeadcountError(draft.attendeeCount);
      if (error) validationErrors[eventId] = error;
    }
    setErrors(validationErrors);
    const firstInvalid = Object.keys(validationErrors)[0];
    if (firstInvalid) {
      requestAnimationFrame(() => {
        const input = form.current?.elements.namedItem("count-" + firstInvalid);
        if (input instanceof HTMLInputElement) input.focus();
      });
      return;
    }

    setPending(true);
    try {
      const attempts = await Promise.allSettled(changes.map(async ({ eventId, draft }) => {
        const attendeeCount = draft.status === "NOT_ATTENDING"
          ? 0
          : guestType === "INDIVIDUAL" ? 1 : Number(draft.attendeeCount);
        const response = await fetchWithTimeout("/api/v1/guest/events/" + encodeURIComponent(eventId) + "/rsvp", {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ accessKey, rsvpStatus: draft.status, attendeeCount }),
        });
        if (response.ok) return null;
        if (response.status === 429) {
          const retryAfter = Number(response.headers.get("retry-after"));
          return {
            message: "Wait before trying this response again.",
            retryAfter: Number.isFinite(retryAfter) && retryAfter > 0 ? Math.ceil(retryAfter) : 60,
          };
        }
        const body = (await response.json()) as { error?: { message?: string } };
        return { message: body.error?.message || "This response could not be saved. Please try again." };
      }));
      const updated = { ...saved };
      const failed: Record<string, string> = {};
      let successes = 0;
      let retryAfter = 0;
      attempts.forEach((attempt, index) => {
        const { eventId, draft } = changes[index];
        if (attempt.status === "fulfilled" && attempt.value === null) {
          updated[eventId] = draft;
          successes += 1;
        } else {
          const failure = attempt.status === "fulfilled" ? attempt.value : null;
          failed[eventId] = failure?.message ?? "We couldn't reach Vivaahly. Try again.";
          retryAfter = Math.max(retryAfter, failure?.retryAfter ?? 0);
        }
      });
      setSaved(updated);
      setErrors(failed);
      if (successes === changes.length) {
        showView("saved");
        return;
      }
      const savedPrefix = successes ? successes + (successes === 1 ? " response saved. " : " responses saved. ") : "";
      if (retryAfter > 0) {
        const unit = retryAfter === 1 ? "second" : "seconds";
        setSaveMessage(savedPrefix + "Your remaining choices are still here. Wait about " + retryAfter + " " + unit + " and select Save responses again.");
      } else {
        setSaveMessage(successes
          ? savedPrefix + "Try saving the remaining changes again."
          : "Your changes couldn't be saved. Check the highlighted ceremonies and try again.");
      }
      requestAnimationFrame(() => document.getElementById("rsvp-save-feedback")?.focus());
    } finally {
      setPending(false);
    }
  }

  const primaryAction = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-on-primary hover:bg-primary-container disabled:cursor-not-allowed disabled:opacity-50";

  return (
    <main className="min-h-screen bg-surface font-body-md text-on-surface antialiased">
      <header className="border-b border-outline-variant/50 bg-surface-container-low">
        <div className="mx-auto flex min-h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:px-8">
          <Brand href={null} />
          {view === "invitation" && events.length ? (
            <button type="button" onClick={() => showView("rsvp")} className="min-h-11 rounded-lg px-2 text-sm font-semibold text-primary hover:underline">{rsvpLabel}</button>
          ) : null}
        </div>
      </header>

      {view === "invitation" ? (
        <div className="mx-auto max-w-5xl px-4 pb-10 pt-4 sm:px-8 sm:pt-8">
          <article className="rounded-2xl border border-outline-variant/65 bg-white px-4 py-5 sm:px-8 sm:py-8">
            <div className="text-center">
              <p className="text-xs font-semibold uppercase tracking-wider text-secondary">Private wedding invitation</p>
              <h1 ref={heading} tabIndex={-1} className="mt-1.5 break-words font-headline-lg text-4xl leading-tight text-primary sm:text-6xl">{coupleName}</h1>
              <p className="mt-2 text-sm leading-6 text-on-surface-variant sm:text-base">{[weddingDate, weddingCity].filter(Boolean).join(" · ")}</p>
            </div>
            <div className="mt-4 border-t border-outline-variant/60 pt-4 sm:mt-6 sm:flex sm:items-center sm:justify-between sm:gap-6 sm:pt-6">
              <div>
                <p className="text-base font-semibold sm:text-lg">Namaste {greetingName},</p>
                <p className="mt-1 max-w-xl text-sm leading-6 text-on-surface-variant">We warmly invite {guestType === "FAMILY" ? "you and your family" : "you"} to celebrate with us.</p>
                {savedCount ? <p className="mt-1 text-sm font-medium text-emerald-900">{savedCount} of {events.length} responses saved</p> : null}
              </div>
              {events.length ? (
                <button type="button" onClick={() => showView("rsvp")} className={primaryAction + " mt-3 w-full shrink-0 sm:mt-0 sm:w-auto " + styles.rsvpButton}>
                  {rsvpLabel}
                  <UiIcon name="arrow-right" className={styles.rsvpArrow + " h-4 w-4 shrink-0"} />
                </button>
              ) : null}
            </div>
          </article>

          <section aria-labelledby="invited-ceremonies" className="mt-5 sm:mt-8">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3">
              <h2 id="invited-ceremonies" className="font-headline-lg text-2xl leading-tight sm:text-3xl">Your invited ceremonies</h2>
              <span className="text-xs font-medium text-on-surface-variant">{events.length} {events.length === 1 ? "ceremony" : "ceremonies"}</span>
            </div>
            {events.length ? (
              <CeremonyAgenda events={events} saved={saved} guestType={guestType} />
            ) : <p className="rounded-xl border border-outline-variant/60 bg-white p-4 text-sm">Ceremony details will be shared with you soon.</p>}
          </section>
          <p className="mt-5 flex items-start gap-2 rounded-xl border border-outline-variant/60 bg-surface-container-low p-3 text-xs leading-5 text-on-surface-variant">
            <UiIcon name="lock" className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <span>This private invitation is for {guestName}. Please keep the link private.</span>
          </p>
        </div>
      ) : (
        <div className="mx-auto max-w-3xl px-4 pb-6 pt-3 sm:px-8 sm:pt-6">
          <button type="button" disabled={pending} onClick={() => showView("invitation")} className="inline-flex min-h-11 items-center gap-2 rounded-lg text-sm font-semibold text-primary hover:underline disabled:opacity-50">
            <UiIcon name="arrow-left" className="h-4 w-4" />Back to invitation
          </button>
          {view === "rsvp" ? (
            <form ref={form} onSubmit={submit} noValidate className="mt-2" aria-busy={pending}>
              <header className="mb-4">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <h1 ref={heading} tabIndex={-1} className="font-headline-lg text-4xl leading-tight text-primary">RSVP</h1>
                  <span className="rounded-full bg-surface-container px-3 py-1 text-xs font-semibold" aria-live="polite">{chosenCount} of {events.length} ceremonies answered</span>
                </div>
                <p className="mt-1 text-sm leading-6 text-on-surface-variant">Respond to the ceremonies you can confirm today. You can return to this invitation to answer the rest.</p>
              </header>
              <div className="space-y-3">
                {events.map((item) => {
                  const draft = drafts[item.id];
                  const countVisible = guestType === "FAMILY" && draft.status === "ATTENDING";
                  const changed = changedIds.has(item.id);
                  const countError = countVisible && changed && draft.attendeeCount
                    ? familyHeadcountError(draft.attendeeCount)
                    : undefined;
                  const error = countError || errors[item.id];
                  const needsCountReview = countVisible && changed && !error && Number(draft.attendeeCount) > headcountReviewThreshold;
                  const errorId = "rsvp-error-" + item.id;
                  const countId = "count-" + item.id;
                  const reviewId = "rsvp-count-review-" + item.id;
                  return (
                    <fieldset key={item.id} disabled={pending} className={"min-w-0 rounded-xl border bg-white p-3.5 disabled:opacity-75 sm:p-4 " + (error ? "border-error/55" : "border-outline-variant/65")}>
                      <legend className="sr-only">RSVP for {item.title}</legend>
                      <div className="sm:flex sm:items-center sm:justify-between sm:gap-4">
                        <div className="min-w-0">
                          <h2 className="break-words text-base font-semibold">{item.title}</h2>
                          <p className="mt-0.5 text-sm leading-5 text-on-surface-variant">{item.dateLabel} · {item.timeLabel}</p>
                        </div>
                        <div className="mt-3 grid grid-cols-2 gap-2 sm:mt-0 sm:flex sm:shrink-0">
                          <AttendanceChoice id={item.id} label="Attending" checked={draft.status === "ATTENDING"} attending onChange={() => updateDraft(item.id, { status: "ATTENDING" })} />
                          <AttendanceChoice id={item.id} label="Not attending" checked={draft.status === "NOT_ATTENDING"} onChange={() => updateDraft(item.id, { status: "NOT_ATTENDING" })} />
                        </div>
                      </div>
                      {countVisible || changed ? (
                        <div className={"flex flex-wrap items-start justify-end gap-x-4 gap-y-0.5 " + (countVisible ? "mt-3 border-t border-outline-variant/50 pt-3" : "mt-1")}>
                          {countVisible ? (
                            <div className="min-w-0 flex-1 basis-36">
                              <label htmlFor={countId} className="block text-sm font-semibold">Family members attending</label>
                              <input id={countId} name={countId} type="text" inputMode="numeric" placeholder="e.g. 4"
                                value={draft.attendeeCount}
                                onChange={(input) => updateDraft(item.id, { attendeeCount: input.target.value })}
                                aria-invalid={Boolean(error)} aria-describedby={error ? errorId : needsCountReview ? reviewId : undefined}
                                className={"mt-1.5 min-h-11 w-full max-w-36 scroll-mb-32 rounded-lg border bg-surface-container-low px-3 text-base " + (error ? "border-error" : "border-outline-variant")}
                              />
                              {needsCountReview ? <p id={reviewId} className="mt-1.5 text-sm text-secondary" role="status">Please double-check this headcount before saving.</p> : null}
                            </div>
                          ) : null}
                          {changed ? (
                            <button
                              type="button"
                              onClick={() => undoChoice(item.id)}
                              className={"inline-flex min-h-11 shrink-0 rounded-lg px-1 text-sm font-semibold text-primary underline decoration-primary/65 underline-offset-4 hover:decoration-current " + (countVisible ? "items-start" : "items-center")}
                            >
                              {saved[item.id].status ? "Undo edit" : "Clear choice"}
                            </button>
                          ) : null}
                        </div>
                      ) : null}
                      {error ? <p id={errorId} className="mt-2 text-sm font-medium text-error" role="alert">{error}</p> : null}
                    </fieldset>
                  );
                })}
              </div>
              <footer className="sticky bottom-0 mt-4 border-t border-outline-variant/65 bg-surface/95 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-sm">
                {saveMessage ? <p id="rsvp-save-feedback" tabIndex={-1} role="alert" className="mb-2 rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{saveMessage}</p> : null}
                <div className="flex justify-end">
                  <button type="submit" disabled={pending || !changes.length} className={primaryAction + " w-full sm:w-auto"}>
                    {pending ? <LoadingSpinner className="h-4 w-4" /> : null}{pending ? "Saving responses…" : "Save responses"}
                  </button>
                </div>
              </footer>
            </form>
          ) : (
            <section className="mt-2 rounded-2xl border border-outline-variant/65 bg-white p-4 sm:p-6">
              <div className="flex items-start gap-3" role="status">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-800"><UiIcon name="check-circle" className="h-5 w-5" /></span>
                <div>
                  <h1 ref={heading} tabIndex={-1} className="font-headline-lg text-3xl leading-tight text-primary">Your responses are saved</h1>
                  <p className="mt-1 text-sm leading-6 text-on-surface-variant">{savedCount} of {events.length} responses saved{awaiting ? " · " + awaiting + " awaiting response" : ""}</p>
                </div>
              </div>
              <ul className="mt-4 divide-y divide-outline-variant/60 border-y border-outline-variant/60">
                {events.map((item) => (
                  <li key={item.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
                    <div className="min-w-0">
                      <p className="break-words text-sm font-semibold">{item.title}</p>
                      <p className="text-xs leading-5 text-on-surface-variant">{item.dateLabel} · {item.timeLabel}</p>
                    </div>
                    <ResponseBadge response={saved[item.id]} guestType={guestType} />
                  </li>
                ))}
              </ul>
              <div className="mt-4 flex justify-end">
                <button type="button" onClick={() => showView("rsvp")} className={primaryAction + " w-full sm:w-auto"}>{rsvpLabel}</button>
              </div>
            </section>
          )}
        </div>
      )}
    </main>
  );
}

function CeremonyAgenda({ events, saved, guestType }: {
  events: EventItem[];
  saved: Record<string, GuestRsvpDraft>;
  guestType: GuestType;
}) {
  const days = new Map<string, EventItem[]>();
  for (const event of events) {
    const day = days.get(event.dateKey);
    if (day) day.push(event);
    else days.set(event.dateKey, [event]);
  }

  return (
    <div className="space-y-3.5 sm:space-y-4">
      {Array.from(days, ([dateKey, entries]) => (
        <section key={dateKey} aria-labelledby={"ceremony-day-" + dateKey} className="rounded-2xl border border-outline-variant/55 bg-white px-4 py-3.5 shadow-sm sm:px-6 sm:py-4">
          <h3 id={"ceremony-day-" + dateKey} className="flex items-center gap-2.5 text-xs font-semibold tracking-wide text-primary">
            <span aria-hidden="true" className="h-px w-5 shrink-0 bg-secondary/55" />
            <time dateTime={dateKey}>{entries[0].dateLabel}</time>
          </h3>
          <ul className="mt-2 min-w-0 divide-y divide-outline-variant/40">
            {entries.map((item) => (
              <li key={item.id} className="py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
                  <h4 className="min-w-0 wrap-break-word font-headline-lg text-2xl leading-tight text-primary sm:text-[1.7rem]">{item.title}</h4>
                  {saved[item.id].status ? <ResponseBadge response={saved[item.id]} guestType={guestType} /> : null}
                </div>
                <p className="mt-1 flex items-center gap-2 text-sm font-medium leading-5 text-on-surface-variant">
                  <UiIcon name="clock" className="h-4 w-4 shrink-0 text-secondary" />
                  <span>{item.timeLabel}</span>
                </p>
                {item.venue || item.address ? (
                  <p className="mt-1 flex gap-2 text-sm leading-5 text-on-surface-variant">
                    <UiIcon name="map-pin" className="mt-0.5 h-4 w-4 shrink-0 text-secondary" />
                    <span className="min-w-0 wrap-break-word">{[item.venue, item.address].filter(Boolean).join(" · ")}</span>
                  </p>
                ) : null}
                {item.dressCode ? (
                  <p className="mt-2 w-fit max-w-full wrap-break-word rounded-lg bg-surface-container-low px-2.5 py-1 text-xs leading-5 text-on-surface-variant">
                    <strong className="font-semibold text-on-surface">Dress code:</strong> {item.dressCode}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function AttendanceChoice({ id, label, checked, attending, onChange }: {
  id: string;
  label: string;
  checked: boolean;
  attending?: boolean;
  onChange: () => void;
}) {
  const tone = checked
    ? attending ? attendingTone : declinedTone
    : "border-outline-variant bg-white text-on-surface hover:bg-surface-container-low";
  return (
    <label className={"flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-center text-sm font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-primary sm:px-3 " + tone}>
      <input id={(attending ? "attend-" : "decline-") + id} type="radio" className="sr-only" name={"status-" + id} checked={checked} onChange={onChange} />
      {checked ? <UiIcon name={attending ? "check-circle" : "close-circle"} className="h-4 w-4 shrink-0" /> : null}
      <span>{label}</span>
    </label>
  );
}

function ResponseBadge({ response, guestType }: { response: GuestRsvpDraft; guestType: GuestType }) {
  if (!response.status) return <span className="rounded-full bg-surface-container px-2.5 py-1 text-xs font-medium text-on-surface-variant">Awaiting response</span>;
  const attending = response.status === "ATTENDING";
  return (
    <span className={"inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold " + (attending ? attendingTone : declinedTone)}>
      <UiIcon name={attending ? "check-circle" : "close-circle"} className="h-3.5 w-3.5 shrink-0" />
      {attending ? "Attending" : "Not attending"}
      {attending && guestType === "FAMILY" && response.attendeeCount ? " · " + response.attendeeCount + (response.attendeeCount === "1" ? " guest" : " guests") : ""}
    </span>
  );
}
