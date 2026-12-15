/**
 * Application Nexus: ticket queries shared by /tickets and /users/{id}/tickets.
 */
import { and, desc, eq, inArray, sql, type SQL } from "drizzle-orm";
import { db, supportTickets, ticketReplies, nexusTicketNotes } from "@/lib/db";
import type { SupportTicket } from "@/lib/db";
import { encodeCursor, type Cursor } from "./http";
import { buildThread, mapTicket } from "./mappers";

// Postgres stores microseconds, JavaScript only milliseconds. Cursors and ordering use
// millisecond precision on both sides so a page boundary never skips or repeats a ticket.
export const updatedMs = sql`date_trunc('milliseconds', ${supportTickets.updatedAt})`;

export interface TicketPage {
  items: ReturnType<typeof mapTicket>[];
  next_cursor?: string;
}

export async function listTickets(opts: {
  where?: SQL;
  limit: number;
  cursor?: Cursor | null;
}): Promise<TicketPage> {
  const cursorWhere = opts.cursor
    ? sql`(${updatedMs} < ${opts.cursor.t}::timestamptz
           or (${updatedMs} = ${opts.cursor.t}::timestamptz and ${supportTickets.id}::text < ${opts.cursor.i}))`
    : undefined;

  const rows = await db.select().from(supportTickets)
    .where(and(opts.where, cursorWhere))
    .orderBy(desc(updatedMs), desc(supportTickets.id))
    .limit(opts.limit + 1);

  const hasMore = rows.length > opts.limit;
  const page = hasMore ? rows.slice(0, opts.limit) : rows;

  // Latest conversation message per ticket, for last_message_preview.
  const latest = new Map<string, string>();
  if (page.length) {
    const replies = await db.selectDistinctOn([ticketReplies.ticketId], {
      ticketId: ticketReplies.ticketId,
      body: ticketReplies.body,
    }).from(ticketReplies)
      .where(inArray(ticketReplies.ticketId, page.map((t) => t.id)))
      .orderBy(ticketReplies.ticketId, desc(ticketReplies.createdAt));
    for (const r of replies) latest.set(r.ticketId, r.body);
  }

  const out: TicketPage = { items: page.map((t) => mapTicket(t, latest.get(t.id))) };
  if (hasMore) {
    const last = page[page.length - 1];
    out.next_cursor = encodeCursor({ t: last.updatedAt.toISOString(), i: last.id });
  }
  return out;
}

/** One ticket with its whole conversation (messages and internal notes). */
export async function loadTicketDetail(ticket: SupportTicket) {
  const [replies, notes] = await Promise.all([
    db.select().from(ticketReplies).where(eq(ticketReplies.ticketId, ticket.id)),
    db.select().from(nexusTicketNotes).where(eq(nexusTicketNotes.ticketId, ticket.id)),
  ]);
  const messages = buildThread(ticket, replies, notes);
  const lastConversation = [...replies].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
  return { ...mapTicket(ticket, lastConversation?.body), messages };
}

/** Escape LIKE wildcards in a search term. */
export function likeEscape(s: string) {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}
