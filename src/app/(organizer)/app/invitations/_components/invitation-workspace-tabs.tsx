import Link from "next/link";

export function InvitationWorkspaceTabs({ active }: { active: "delivery" | "rsvp" }) {
  return (
    <nav aria-label="Invitations workspace" className="inline-flex w-fit rounded-xl bg-surface-container-high p-1 shadow-inner">
      <Link
        href="/app/invitations"
        aria-current={active === "delivery" ? "page" : undefined}
        className={`rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${active === "delivery" ? "bg-primary text-on-primary shadow-sm" : "text-on-surface-variant hover:text-on-surface"}`}
      >
        Invitation Delivery
      </Link>
      <Link
        href="/app/invitations/rsvp"
        aria-current={active === "rsvp" ? "page" : undefined}
        className={`rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${active === "rsvp" ? "bg-primary text-on-primary shadow-sm" : "text-on-surface-variant hover:text-on-surface"}`}
      >
        RSVP Responses
      </Link>
    </nav>
  );
}
