import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { UiIcon } from "@/components/ui-icon";
import { requireCurrentOrganizer } from "@/modules/auth/auth.server";
import { getGuestInvitationService } from "@/modules/guest-invitations/guest-invitation.server";
import { coupleDisplayName } from "@/modules/wedding/wedding.presentation";
import { getWeddingService } from "@/modules/wedding/wedding.server";
import { renderGuestInvitationEmail } from "@/server/providers/resend/guest-invitation-email";

export const metadata: Metadata = { title: "Invitation email preview" };
export const dynamic = "force-dynamic";

export default async function InvitationPreviewPage() {
  const organizer = await requireCurrentOrganizer();
  if (!organizer.membership) redirect("/app/onboarding");
  const [hub, wedding] = await Promise.all([
    (await getGuestInvitationService()).listHub(organizer.membership, { page: 1, pageSize: 10 }),
    (await getWeddingService()).getWeddingForOrganizer(organizer.membership),
  ]);
  const recipient = hub.invitations.find((item) => item.primaryContact.email) ?? hub.invitations[0];
  const coupleName = coupleDisplayName(
    wedding.couple.groom.name.en,
    wedding.couple.bride.name.en,
  );
  const preview = recipient ? renderGuestInvitationEmail({
    guestName: recipient.displayName.en,
    primaryContactName: recipient.primaryContact.name.en,
    guestType: recipient.guestType,
    coupleName,
    weddingDate: wedding.mainWeddingDate,
    weddingCity: wedding.primaryVenue.city.en,
    events: recipient.assignedEvents,
    invitationUrl: null,
    brandMarkUrl: "/brand/vivaahly-mark.png",
  }) : null;

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-5 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div>
          <Link href="/app/invitations" className="inline-flex items-center gap-2 text-sm font-semibold text-primary hover:underline"><UiIcon name="arrow-left" className="h-4 w-4" /> Back to guest invitations</Link>
          <h1 className="mt-5 font-headline-lg text-[2.35rem] leading-tight text-primary sm:text-[2.8rem]">Invitation email preview</h1>
          <p className="mt-1 text-sm text-on-surface-variant">This is the email guests receive. Each email includes only that guest&apos;s assigned ceremonies.</p>
        </div>
        <span className="w-fit rounded-full bg-surface-container-high px-3 py-1.5 text-xs font-semibold text-on-surface-variant">Preview only</span>
      </div>

      {!recipient || !preview ? <section className="mt-7 rounded-2xl border border-dashed border-outline-variant bg-white px-6 py-16 text-center"><UiIcon name="mail" className="mx-auto h-8 w-8 text-primary" /><h2 className="mt-4 font-headline-lg text-2xl font-semibold text-primary">Add a guest to preview the email</h2><p className="mt-2 text-sm text-on-surface-variant">The preview uses a real guest name and their assigned ceremonies.</p><Link href="/app/guests/new" className="mt-6 inline-flex min-h-11 items-center rounded-xl bg-primary px-5 text-sm font-semibold text-on-primary">Add guest</Link></section> : (
        <div className="mt-7 grid gap-6 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start">
          <iframe
            title="Guest invitation email preview"
            sandbox=""
            srcDoc={preview.html}
            className="h-[36rem] w-full rounded-2xl border border-outline-variant/70 bg-surface-container-low sm:h-[40rem]"
          />
          <aside className="rounded-2xl border border-outline-variant/60 bg-white p-5 shadow-sm"><h2 className="text-sm font-semibold text-on-surface">Preview recipient</h2><p className="mt-3 text-sm font-semibold text-primary">{recipient.displayName.en}</p><p className="mt-1 break-all text-xs text-on-surface-variant">{recipient.primaryContact.email ?? "No email on file"}</p><div className="mt-5 border-t border-outline-variant/60 pt-4"><p className="text-[10px] font-semibold uppercase tracking-wider text-outline">Subject</p><p className="mt-1 text-sm leading-5 text-on-surface">The wedding celebration of {coupleName}</p></div><div className="mt-4 rounded-xl bg-surface-container-low p-3 text-xs leading-5 text-on-surface-variant">Personal invitation access is added only during real delivery. It is never exposed in this organizer preview.</div></aside>
        </div>
      )}
    </main>
  );
}
