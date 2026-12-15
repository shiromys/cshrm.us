/**
 * Application Nexus: translate CloudSourceHRM records into the spec v5 data shapes.
 */
import { createHash } from "crypto";
import type { SupportTicket, TicketReply, NexusTicketNote, User } from "@/lib/db";

export const iso = (d: Date) => d.toISOString();

// ── Guests ───────────────────────────────────────────────────────────────────
// Contact-form visitors have no account (support_tickets.user_id is null).
// The spec wants a stable id for them, so we derive one from the email address.
export const GUEST_ID_RE = /^g-[0-9a-f]{16}$/;

export function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

export function guestHash(email: string): string {
  return createHash("sha256").update(normalizeEmail(email), "utf8").digest("hex").slice(0, 16);
}

export function guestIdFor(email: string): string {
  return `g-${guestHash(email)}`;
}

// ── Status, priority, channel ────────────────────────────────────────────────
type DbStatus = SupportTicket["status"];
export type NexusStatus = "open" | "pending" | "resolved" | "closed";

const TO_NEXUS_STATUS: Record<DbStatus, NexusStatus> = {
  open: "open",
  in_progress: "pending",
  resolved: "resolved",
  closed: "closed",
};
const FROM_NEXUS_STATUS: Record<NexusStatus, DbStatus> = {
  open: "open",
  pending: "in_progress",
  resolved: "resolved",
  closed: "closed",
};

export const NEXUS_STATUSES = Object.keys(FROM_NEXUS_STATUS) as NexusStatus[];
export const NEXUS_PRIORITIES = ["low", "normal", "high", "urgent"] as const;

export const toDbStatus = (s: NexusStatus): DbStatus => FROM_NEXUS_STATUS[s];

// ── Ticket ───────────────────────────────────────────────────────────────────
export function mapTicket(t: SupportTicket, latestMessageBody?: string | null) {
  const preview = (latestMessageBody ?? t.body ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
  return {
    id: t.id,
    subject: t.subject,
    status: TO_NEXUS_STATUS[t.status],
    priority: t.priority,
    channel: t.source === "in_app" ? "in_app" : "form",
    user_id: t.userId ?? guestIdFor(t.submitterEmail),
    user_email: t.submitterEmail,
    user_name: t.submitterName,
    assignee: t.nexusAssignee ?? null,
    created_at: iso(t.createdAt),
    updated_at: iso(t.updatedAt),
    last_message_preview: preview,
  };
}

// ── Messages ─────────────────────────────────────────────────────────────────
export interface NexusMessage {
  id: string;
  ticket_id: string;
  type: "user" | "reply" | "note";
  author: string;
  body_text: string;
  body_html: string | null;
  attachments: never[];
  created_at: string;
}

/** The ticket's first message lives on the ticket itself (support_tickets.body). */
export function firstMessage(t: SupportTicket): NexusMessage {
  return {
    id: `first-${t.id}`,
    ticket_id: t.id,
    type: "user",
    author: t.submitterName,
    body_text: t.body,
    body_html: null,
    attachments: [],
    created_at: iso(t.createdAt),
  };
}

export function mapReply(r: TicketReply): NexusMessage {
  return {
    id: r.id,
    ticket_id: r.ticketId,
    type: r.isStaff ? "reply" : "user",
    author: r.authorName,
    body_text: r.body,
    body_html: null,
    attachments: [],
    created_at: iso(r.createdAt),
  };
}

export function mapNote(n: NexusTicketNote): NexusMessage {
  return {
    id: n.id,
    ticket_id: n.ticketId,
    type: "note",
    author: n.author,
    body_text: n.body,
    body_html: null,
    attachments: [],
    created_at: iso(n.createdAt),
  };
}

/** Whole conversation, oldest first. */
export function buildThread(t: SupportTicket, replies: TicketReply[], notes: NexusTicketNote[]): NexusMessage[] {
  return [firstMessage(t), ...replies.map(mapReply), ...notes.map(mapNote)]
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
}

// ── Users ────────────────────────────────────────────────────────────────────
const PLAN_NAMES: Record<User["tier"], string> = { free: "Free", standard: "Standard" };

export function mapRegisteredUser(u: User, lastActiveAt: Date | null, previousIds: string[]) {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    plan: PLAN_NAMES[u.tier] ?? u.tier,
    account_status: u.status, // active | suspended
    account_type: "registered" as const,
    previous_ids: previousIds,
    created_at: iso(u.createdAt),
    last_active_at: lastActiveAt ? iso(lastActiveAt) : null,
    email_verified: u.emailVerified,
  };
}

export function mapGuestUser(g: { email: string; name: string; firstAt: Date; lastAt: Date }) {
  return {
    id: guestIdFor(g.email),
    name: g.name,
    email: normalizeEmail(g.email),
    plan: "None",
    account_status: "active",
    account_type: "guest" as const,
    previous_ids: [] as string[],
    created_at: iso(g.firstAt),
    last_active_at: iso(g.lastAt),
    email_verified: false,
  };
}
