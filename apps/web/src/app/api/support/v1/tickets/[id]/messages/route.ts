import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, supportTickets, ticketReplies, nexusTicketNotes } from "@/lib/db";
import { nexusRoute } from "@/lib/nexus/auth";
import { UUID_RE, nexusError } from "@/lib/nexus/http";
import { mapNote, mapReply } from "@/lib/nexus/mappers";
import { sendReplyEmail } from "@/lib/nexus/email";

const MAX_BODY = 20_000;

// POST /support/v1/tickets/{id}/messages
// Body: { "type": "reply" | "note", "body_text": "...", "author"?: "Display name" }
//  - reply: emailed to the user from CloudSourceHRM and saved on the ticket. Does NOT change the status.
//  - note:  internal, saved for support staff only. Never shown to the user.
export const POST = nexusRoute<{ id: string }>("support", async ({ request, params, agent }) => {
  if (!UUID_RE.test(params.id)) return nexusError(404, "not_found", "CloudSourceHRM has no ticket with that id.");

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return nexusError(400, "bad_request", "The request body must be JSON.");
  }

  const type = body?.type;
  if (type !== "reply" && type !== "note") {
    return nexusError(400, "bad_request", 'type must be "reply" or "note".');
  }
  const text = typeof body.body_text === "string" ? body.body_text.trim() : "";
  if (!text) return nexusError(400, "bad_request", "body_text is required.");
  if (text.length > MAX_BODY) return nexusError(400, "bad_request", `body_text must be ${MAX_BODY} characters or fewer.`);

  const author = typeof body.author === "string" && body.author.trim() ? body.author.trim().slice(0, 255) : null;

  const [ticket] = await db.select().from(supportTickets).where(eq(supportTickets.id, params.id)).limit(1);
  if (!ticket) return nexusError(404, "not_found", "CloudSourceHRM has no ticket with that id.");

  if (type === "note") {
    const [note] = await db.insert(nexusTicketNotes).values({
      ticketId: ticket.id,
      author: author ?? agent ?? "Support",
      body: text,
    }).returning();
    await db.update(supportTickets).set({ updatedAt: new Date() }).where(eq(supportTickets.id, ticket.id));
    return NextResponse.json(mapNote(note), { status: 201 });
  }

  // Reply: send first, save second. A reply exists in the thread only if the user was actually emailed,
  // so a failed send can be retried without leaving a ghost reply behind.
  try {
    await sendReplyEmail(ticket, text, author);
  } catch (e) {
    console.error("[nexus] reply email failed:", e);
    return nexusError(502, "email_failed", "CloudSourceHRM could not send the email to the user. Nothing was saved. Please try again.");
  }

  const now = new Date();
  const [reply] = await db.insert(ticketReplies).values({
    ticketId: ticket.id,
    authorId: null,
    authorName: author ?? "CloudSourceHRM Support",
    isStaff: true,
      body: text,
    emailedAt: now,
  }).returning();
  await db.update(supportTickets).set({ updatedAt: now }).where(eq(supportTickets.id, ticket.id));

  return NextResponse.json(mapReply(reply), { status: 201 });
});
