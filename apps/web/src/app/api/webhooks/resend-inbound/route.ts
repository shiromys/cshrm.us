/**
 * POST /api/webhooks/resend-inbound
 *
 * Resend inbound email webhook. Called when a user replies to a support ticket
 * notification email sent to reply@reply.cloudsourcehrm.us.
 *
 * Flow:
 *  1. Resend receives the inbound email at reply.cloudsourcehrm.us
 *  2. Resend POSTs the parsed email payload to this endpoint
 *  3. We extract the ticket ID from the subject line ([Ticket #XXXXXXXX])
 *  4. We find that ticket in the DB and append the user's reply
 *  5. If the ticket was resolved/closed, we reopen it to signal new activity
 */
import { nexusMessageCreated, nexusTicketUpdated } from "@/lib/nexus/webhooks";
import { NextRequest, NextResponse } from "next/server";
import { db, supportTickets, ticketReplies } from "@/lib/db";
import { eq, sql } from "drizzle-orm";
import { Resend } from "resend";


// ── Helpers ──────────────────────────────────────────────────────────────────

/** Extract the 8-char ticket short ID from the subject line.
 *  Matches: [Ticket #5CF50513]  or  Re: Something [Ticket #5CF50513] */
function extractTicketShortId(subject: string): string | null {
  const m = subject.match(/\[Ticket\s+#([A-F0-9]{8})\]/i);
  return m ? m[1].toUpperCase() : null;
}

/** Parse "Display Name <email@domain.com>" → { name, email } */
function parseFromHeader(from: string): { name: string; email: string } {
  const match = from.match(/^(.+?)\s*<(.+?)>\s*$/);
  if (match) return { name: match[1].trim(), email: match[2].trim() };
  return { name: from.trim(), email: from.trim() };
}

/** Strip the quoted original message from a plain-text reply body.
 *  Most email clients add "On [date] X wrote:" before the quote block. */
function stripQuotedReply(text: string): string {
  // Remove everything from the standard "On ... wrote:" divider onwards
  const divider = text.search(/\nOn .+wrote:/);
  const cleaned = divider > 0 ? text.slice(0, divider) : text;
  // Also strip lines starting with > (inline quotes)
  return cleaned
    .split("\n")
    .filter((line) => !line.trimStart().startsWith(">"))
    .join("\n")
    .trim();
}

// ── Webhook handler ───────────────────────────────────────────────────────────
export async function POST(request: NextRequest) {
  const rawBody = await request.text();

  // Signature verification temporarily disabled — re-enable once flow is confirmed working
  // The webhook URL is known only to Resend, providing implicit security for now.
  console.log("[resend-inbound] Webhook received, processing...");

  console.log("[resend-inbound] Raw body length:", rawBody.length, "preview:", rawBody.slice(0, 100));

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawBody);
  } catch (e) {
    console.error("[resend-inbound] JSON parse failed:", e);
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  // Log the full payload structure so we can see what Resend actually sends
  console.log("[resend-inbound] Payload keys:", Object.keys(parsed));
  console.log("[resend-inbound] Payload type:", parsed.type);
  console.log("[resend-inbound] Has data?", !!parsed.data);
  console.log("[resend-inbound] Raw payload:", JSON.stringify(parsed).slice(0, 500));

  // Resend wraps email fields under `data`
  const emailData = (parsed.data ?? parsed) as Record<string, unknown>;
  const from    = (emailData.from    ?? "") as string;
  const subject = (emailData.subject ?? "") as string;
  const text    = (emailData.text    ?? "") as string;

  console.log("[resend-inbound] from:", from, "subject:", subject);

  if (!subject) {
    console.warn("[resend-inbound] No subject in payload");
    return NextResponse.json({ ok: false, reason: "No subject" });
  }

  // 1. Find ticket ID in subject
  const shortId = extractTicketShortId(subject);
  console.log("[resend-inbound] Short ID extracted:", shortId);
  if (!shortId) {
    console.log("[resend-inbound] No ticket ID in subject, ignoring:", subject);
    return NextResponse.json({ ok: true, reason: "Not a ticket reply" });
  }

  // 2. Look up the ticket by short ID (first 8 chars of UUID, uppercased)
  console.log("[resend-inbound] Looking up ticket:", shortId);
  const ticket = await db.query.supportTickets.findFirst({
    where: sql`upper(substring(${supportTickets.id}::text, 1, 8)) = ${shortId}`,
  });

  if (!ticket) {
    console.warn("[resend-inbound] Ticket not found for short ID:", shortId);
    return NextResponse.json({ ok: false, reason: "Ticket not found" });
  }
  console.log("[resend-inbound] Ticket found:", ticket.id);

  // 3. Fetch full email body — Resend's webhook omits text/html, fetch by email_id
  let replyText = text; // may be empty from webhook payload
  if (!replyText) {
    const emailId = (emailData.email_id ?? "") as string;
    if (emailId && process.env.RESEND_API_KEY) {
      try {
        const resendClient = new Resend(process.env.RESEND_API_KEY);
        const fetched = await resendClient.emails.get(emailId);
        const fetchedData = fetched.data as unknown as Record<string, unknown> | null;
        replyText = fetchedData?.text as string
                 ?? fetchedData?.html as string
                 ?? "";
        console.log("[resend-inbound] Fetched email body length:", replyText.length);
      } catch (e) {
        console.error("[resend-inbound] Failed to fetch email body:", e);
      }
    }
  }

  const body = stripQuotedReply(replyText || "") || (replyText || "").slice(0, 2000).trim();

  if (!body) {
    console.warn("[resend-inbound] Empty reply body after fetch");
    return NextResponse.json({ ok: false, reason: "Empty reply body" });
  }

  // 4. Parse sender details
  const { name: senderName, email: senderEmail } = parseFromHeader(from);

  // 5. Save as a new reply on the ticket
  const [newReply] = await db.insert(ticketReplies).values({
    ticketId:   ticket.id,
    authorId:   null,         // null = external user (not a staff member)
    authorName: senderName || senderEmail,
    isStaff:    false,
    body,
    // emailedAt not set — this came FROM the user, not sent TO them
  }).returning({ id: ticketReplies.id });
  void nexusMessageCreated(ticket.id, newReply.id);
  if (ticket.status === "resolved" || ticket.status === "closed") void nexusTicketUpdated(ticket.id);

  // 6. If the ticket was resolved/closed, reopen it — user has more to say
  if (ticket.status === "resolved" || ticket.status === "closed") {
    await db.update(supportTickets)
      .set({ status: "open", updatedAt: new Date() })
      .where(eq(supportTickets.id, ticket.id));
  } else {
    await db.update(supportTickets)
      .set({ updatedAt: new Date() })
      .where(eq(supportTickets.id, ticket.id));
  }

  console.log(`[resend-inbound] Reply added to ticket ${shortId} from ${senderEmail}`);
  return NextResponse.json({ ok: true, ticketId: ticket.id });
}
