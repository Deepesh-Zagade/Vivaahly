import type { InvitationEmailContext } from "@/modules/guest-invitations/guest-invitation.types";

type Input = InvitationEmailContext & { invitationUrl: string; brandMarkUrl: string };

function escapeHtml(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#039;");
}

function schedule(date: Date, timezone: string) {
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: timezone }).format(date);
}

export function renderRsvpReminderEmail(input: Input) {
  const greeting = escapeHtml(input.primaryContactName || input.guestName);
  const couple = escapeHtml(input.coupleName);
  const url = escapeHtml(input.invitationUrl);
  const mark = escapeHtml(input.brandMarkUrl);
  const eventRows = input.events.map((event) => `<tr><td style="padding:14px 0;border-bottom:1px solid #eee6e4"><div style="font-family:Georgia,serif;font-size:19px;color:#54142f">${escapeHtml(event.title.en)}</div><div style="margin-top:5px;font-size:13px;color:#6d5a60">${escapeHtml(schedule(event.startAt, input.weddingTimezone))}${event.venueName ? ` · ${escapeHtml(event.venueName)}` : ""}</div></td></tr>`).join("");
  const plainEvents = input.events.map((event) => `• ${event.title.en} — ${schedule(event.startAt, input.weddingTimezone)}`).join("\n");
  return {
    subject: `A gentle RSVP reminder for ${input.coupleName}'s wedding`,
    text: [`Namaste ${input.primaryContactName || input.guestName},`, `We would be delighted to celebrate ${input.coupleName}'s wedding with you. These invited ceremonies are still awaiting your response:`, plainEvents, `Respond or update your RSVP: ${input.invitationUrl}`, "This is your private invitation link. Please keep it private."].join("\n\n"),
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Vivaahly RSVP reminder</title></head><body style="margin:0;background:#faf2f0;color:#1e1b1a;font-family:'Segoe UI',Arial,sans-serif"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:28px 12px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:620px;background:#fff;border:1px solid #eee6e4;border-radius:18px;overflow:hidden"><tr><td style="padding:20px 26px;border-bottom:1px solid #eee6e4"><table role="presentation"><tr><td style="padding-right:10px"><img src="${mark}" width="34" height="34" alt="Vivaahly" style="display:block;border:0"></td><td style="font-family:Georgia,serif;font-size:27px;font-weight:700;color:#54142f">Vivaahly</td></tr></table></td></tr><tr><td style="padding:34px 28px;background:#54142f;text-align:center;color:#fff"><div style="font-size:11px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:#ffdbd2">A gentle RSVP reminder</div><h1 style="margin:10px 0 0;font-family:Georgia,serif;font-size:38px;font-weight:400">${couple}</h1></td></tr><tr><td style="padding:28px"><p style="margin:0;font-family:Georgia,serif;font-size:23px;color:#54142f">Namaste ${greeting},</p><p style="margin:12px 0 20px;font-size:15px;line-height:1.7;color:#524347">We would be delighted to celebrate with you. Please respond to the ceremonies below that are still awaiting your RSVP.</p><table role="presentation" width="100%" cellspacing="0" cellpadding="0">${eventRows}</table><table role="presentation" cellspacing="0" cellpadding="0" style="margin:28px auto 0"><tr><td style="border-radius:11px;background:#702b45"><a href="${url}" style="display:inline-block;padding:14px 25px;color:#fff;text-decoration:none;font-size:15px;font-weight:700">Respond to RSVP&nbsp;&nbsp;→</a></td></tr></table><p style="margin:22px 0 0;text-align:center;color:#857277;font-size:12px;line-height:1.6">This private link is intended for ${escapeHtml(input.guestName)}${input.guestType === "FAMILY" ? " and family" : ""}.</p></td></tr></table></td></tr></table></body></html>`,
  };
}
