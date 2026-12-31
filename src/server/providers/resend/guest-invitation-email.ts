import type { InvitationEmailContext } from "@/modules/guest-invitations/guest-invitation.types";

export type GuestInvitationEmailInput = Pick<
  InvitationEmailContext,
  "guestName" | "primaryContactName" | "guestType" | "coupleName" | "weddingDate" | "weddingCity" | "events"
> & {
  invitationUrl: string | null;
  brandMarkUrl: string;
};

const invitationAction = "View invitation & RSVP";

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

export function renderGuestInvitationEmail(input: GuestInvitationEmailInput) {
  const greeting = "Namaste " + (input.primaryContactName || input.guestName) + ",";
  const invitation = input.guestType === "FAMILY"
    ? "We warmly invite you and your family to celebrate with us."
    : "We warmly invite you to celebrate with us.";
  const date = new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(input.weddingDate);
  const dateAndCity = [date, input.weddingCity].filter(Boolean).join(" · ");
  const ceremonyNames = input.events.map((event) => event.title.en);
  const privacyNote = "This private invitation is for " + input.guestName + ". Please keep the link private.";
  const actionStyle = "display:inline-block;padding:13px 20px;color:#ffffff;background:#702b45;border-radius:10px;text-decoration:none;font-size:15px;font-weight:700;line-height:1.2;";
  const action = input.invitationUrl
    ? `<a href="${escapeHtml(input.invitationUrl)}" style="${actionStyle}">${escapeHtml(invitationAction)} &nbsp;→</a>`
    : `<span style="${actionStyle}">${escapeHtml(invitationAction)} &nbsp;→</span>`;
  const ceremonies = ceremonyNames.length
    ? `<p style="margin:18px 0 5px;font-size:13px;font-weight:700;color:#54142f;">Your invited ceremonies</p>
       <ul style="margin:0;padding:0 0 0 19px;color:#524347;font-size:14px;line-height:1.45;">${ceremonyNames.map((name) => `<li style="margin:0 0 3px;">${escapeHtml(name)}</li>`).join("")}</ul>`
    : "";

  return {
    subject: "The wedding celebration of " + input.coupleName,
    text: [
      input.coupleName,
      dateAndCity,
      greeting + "\n" + invitation,
      input.invitationUrl ? invitationAction + ": " + input.invitationUrl : invitationAction,
      ceremonyNames.length ? "Your invited ceremonies:\n" + ceremonyNames.map((name) => "- " + name).join("\n") : "",
      privacyNote,
    ].filter(Boolean).join("\n\n"),
    html: `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>Vivaahly wedding invitation</title>
    <style>
      @media only screen and (max-width: 480px) {
        .email-outer { padding: 10px 8px !important; }
        .email-content { padding: 14px 16px !important; }
        .couple-names { font-size: 28px !important; }
      }
    </style>
  </head>
  <body style="margin:0;padding:0;background:#faf2f0;color:#1e1b1a;font-family:'Segoe UI',Arial,sans-serif;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(input.coupleName)} invite you to celebrate with them. View your private invitation and RSVP.</div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#faf2f0;">
      <tr><td class="email-outer" align="center" style="padding:18px 12px;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background:#ffffff;border:1px solid #eee6e4;border-radius:16px;overflow:hidden;">
          <tr><td class="email-content" style="padding:12px 24px;">
            <table role="presentation" cellspacing="0" cellpadding="0"><tr>
              <td style="padding-right:8px;"><img src="${escapeHtml(input.brandMarkUrl)}" width="30" height="30" alt="" style="display:block;border:0;"></td>
              <td style="font-family:Georgia,'Times New Roman',serif;font-size:22px;font-weight:700;line-height:1;color:#54142f;">Vivaahly</td>
            </tr></table>
          </td></tr>
          <tr><td class="email-content" style="padding:20px 24px;background:#54142f;color:#ffffff;text-align:center;">
            <div style="font-size:11px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#ffdbd2;">Wedding invitation</div>
            <h1 class="couple-names" style="margin:6px 0 0;font-family:Georgia,'Times New Roman',serif;font-size:36px;font-weight:400;line-height:1.12;color:#ffffff;">${escapeHtml(input.coupleName)}</h1>
            <p style="margin:7px 0 0;font-size:14px;line-height:1.35;color:#ffdbd2;">${escapeHtml(dateAndCity)}</p>
          </td></tr>
          <tr><td class="email-content" style="padding:18px 24px;">
            <p style="margin:0;font-size:15px;font-weight:700;line-height:1.4;color:#54142f;">${escapeHtml(greeting)}</p>
            <p style="margin:6px 0 0;font-size:15px;line-height:1.45;color:#524347;">${escapeHtml(invitation)}</p>
            <p style="margin:14px 0 0;">${action}</p>
            ${ceremonies}
            <p style="margin:14px 0 0;padding-top:12px;border-top:1px solid #eee6e4;color:#524347;font-size:12px;line-height:1.45;">${escapeHtml(privacyNote)}</p>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`,
  };
}
