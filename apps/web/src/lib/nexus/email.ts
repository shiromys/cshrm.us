/**
 * Application Nexus: send a support reply to the user from CloudSourceHRM itself,
 * so the sender address and the email thread stay right (spec section 12, option 1).
 *
 * The subject keeps the "[Ticket #XXXXXXXX]" tag. When the user hits Reply, the
 * inbound-email webhook finds the ticket from that tag and files the answer on it.
 */
import { mailercloud } from "@/lib/email/mailercloud";
import type { SupportTicket } from "@/lib/db";
import { appUrl } from "./manifest";

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const shortTicketId = (id: string) => id.slice(0, 8).toUpperCase();

export async function sendReplyEmail(ticket: SupportTicket, text: string, author: string | null) {
  const short = shortTicketId(ticket.id);
  const from = process.env.MAILERCLOUD_FROM_EMAIL ?? process.env.EMAIL_FROM_ADDRESS ?? "info@cloudsourcehrm.us";
  const replyTo = process.env.SUPPORT_REPLY_ADDRESS ?? from;
  const url = appUrl();
  const signature = author ? `${esc(author)}, CloudSourceHRM Support` : "CloudSourceHRM Support";
  const isFinal = ticket.status === "resolved" || ticket.status === "closed";

  const html = `
    <div style="font-family:sans-serif;max-width:600px;margin:0 auto;color:#1e293b;">
      <div style="background:#1d4ed8;padding:20px 24px;border-radius:8px 8px 0 0;">
        <p style="color:white;margin:0;font-size:14px;font-weight:600;">CloudSourceHRM Support</p>
      </div>
      <div style="border:1px solid #e2e8f0;border-top:none;padding:24px;border-radius:0 0 8px 8px;">
        <p>Hi ${esc(ticket.submitterName)},</p>
        <p>We've replied to your support ticket <strong>#${short}</strong>: <em>${esc(ticket.subject)}</em></p>
        <div style="background:#f8fafc;border-left:3px solid #1d4ed8;padding:16px;margin:16px 0;border-radius:0 4px 4px 0;">
          ${esc(text).replace(/\n/g, "<br/>")}
        </div>
        <p style="color:#64748b;font-size:13px;">— ${signature}</p>
        ${isFinal ? `<p style="font-size:12px;color:#94a3b8;">This ticket is marked as <strong>${ticket.status}</strong>. If you need further help, just reply to this email.</p>` : ""}
        <hr style="border:none;border-top:1px solid #e2e8f0;margin:20px 0;"/>
        <p style="font-size:11px;color:#94a3b8;text-align:center;">
          CloudSourceHRM · <a href="${url}" style="color:#94a3b8;">${url}</a>
        </p>
      </div>
    </div>
  `;

  await mailercloud.sendOne({
    to: ticket.submitterEmail,
    toName: ticket.submitterName,
    fromName: "CloudSourceHRM Support",
    replyTo,
    subject: `Re: ${ticket.subject} [Ticket #${short}]`,
    html,
    text,
  });
}
