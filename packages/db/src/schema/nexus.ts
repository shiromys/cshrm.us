import {
  pgTable, uuid, text, varchar, integer, jsonb, timestamp, index, uniqueIndex,
} from "drizzle-orm/pg-core";
import { supportTickets } from "./support-tickets";

/**
 * Application Nexus integration tables.
 * Everything the Nexus Support API needs that CloudSourceHRM did not already store.
 */

// Every call made with a Nexus key, so actions can be traced to a support person.
// Only the path and the NAMES of query parameters are kept, never their values
// (a query like ?email=... would otherwise put personal data in the log).
export const nexusAuditLog = pgTable("nexus_audit_log", {
  id:     uuid("id").primaryKey().defaultRandom(),
  at:     timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  agent:  varchar("agent", { length: 128 }),   // X-Nexus-Agent: the support person's ID
  method: varchar("method", { length: 10 }).notNull(),
  path:   text("path").notNull(),
  status: integer("status").notNull(),
  scope:  varchar("scope", { length: 32 }),     // "full" or "read" (which key was used)
  ip:     varchar("ip", { length: 45 }),
}, (t) => [index("nexus_audit_log_at_idx").on(t.at)]);

// Idempotency-Key support: a retried reply must never be sent to the user twice.
export const nexusIdempotency = pgTable("nexus_idempotency", {
  key:       text("key").primaryKey(),          // "<METHOD>:<path>:<Idempotency-Key>"
  status:    integer("status"),                 // null while the first request is still running
  body:      jsonb("body"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("nexus_idempotency_created_idx").on(t.createdAt)]);

// Internal notes written in the Nexus. Kept apart from ticket_replies on purpose:
// the member-facing ticket endpoints return every reply on a ticket to its owner,
// and an internal note must never reach the customer.
export const nexusTicketNotes = pgTable("nexus_ticket_notes", {
  id:        uuid("id").primaryKey().defaultRandom(),
  ticketId:  uuid("ticket_id").notNull().references(() => supportTickets.id, { onDelete: "cascade" }),
  author:    varchar("author", { length: 255 }).notNull(),
  body:      text("body").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("nexus_ticket_notes_ticket_idx").on(t.ticketId)]);

// API key generated from Admin > Nexus Integration. Only a SHA-256 hash is stored, so the
// key itself can be shown once and never read back. One active key (revokedAt null) at a time.
export const nexusApiKeys = pgTable("nexus_api_keys", {
  id:         uuid("id").primaryKey().defaultRandom(),
  keyHash:    varchar("key_hash", { length: 64 }).notNull(),
  keyHint:    varchar("key_hint", { length: 32 }).notNull(),   // e.g. "nxs_a1b2...9f8e", safe to show
  createdBy:  varchar("created_by", { length: 255 }),
  createdAt:  timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  revokedAt:  timestamp("revoked_at", { withTimezone: true }),
}, (t) => [uniqueIndex("nexus_api_keys_hash_idx").on(t.keyHash)]);

export type NexusTicketNote = typeof nexusTicketNotes.$inferSelect;
