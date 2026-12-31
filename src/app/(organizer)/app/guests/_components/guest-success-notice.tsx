"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { UiIcon } from "@/components/ui-icon";

const messages = {
  "guest-created": {
    title: "Guest added successfully.",
    detail: "The guest directory and ceremony access now reflect this record.",
  },
  "guest-updated": {
    title: "Guest details updated successfully.",
    detail: "The latest profile, tags, and ceremony access are now saved.",
  },
  "guest-ceremonies-updated": {
    title: "Ceremonies updated.",
    detail: "Resend the invitation to let this guest know.",
  },
  "guest-removed": {
    title: "Guest removed successfully.",
    detail: "The guest is no longer active in this wedding directory.",
  },
} as const;

export type GuestNotice = keyof typeof messages;

export function GuestSuccessNotice({
  notice,
  resendHref,
  title,
  detail,
}: {
  notice: GuestNotice;
  resendHref?: string;
  title?: string;
  detail?: string;
}) {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.delete("notice");
    window.history.replaceState(
      window.history.state,
      "",
      `${url.pathname}${url.search}${url.hash}`,
    );
    if (notice === "guest-ceremonies-updated") return;
    const timeout = window.setTimeout(() => setVisible(false), 5_000);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  if (!visible) return null;
  const message = messages[notice];
  const invitationUpdate = notice === "guest-ceremonies-updated";
  return (
    <div
      className={`mb-6 flex flex-col gap-4 rounded-2xl border p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between ${invitationUpdate
        ? "border-emerald-200 bg-emerald-50 text-emerald-950"
        : "border-secondary/25 bg-secondary-fixed text-on-secondary-fixed"}`}
    >
      <div className="flex min-w-0 items-start gap-3">
        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${invitationUpdate
          ? "bg-emerald-700 text-white"
          : "bg-secondary text-on-secondary"}`}>
          <UiIcon name="check-circle" className="h-4 w-4" />
        </span>
        <div role="status" className="min-w-0">
          <p className="text-title-md font-semibold">{title ?? message.title}</p>
          <p className={`mt-0.5 ${invitationUpdate
            ? "text-base leading-6 text-emerald-900"
            : "text-body-sm text-on-secondary-fixed-variant"}`}>
            {detail ?? message.detail}
          </p>
        </div>
      </div>
      {resendHref ? (
        <Link href={resendHref} className="ml-11 inline-flex min-h-11 w-fit shrink-0 items-center gap-2 rounded-xl bg-primary px-5 text-base font-semibold text-on-primary hover:bg-primary-container sm:ml-0">
          <UiIcon name="send" className="h-4 w-4" />
          Resend invitation
        </Link>
      ) : null}
    </div>
  );
}
