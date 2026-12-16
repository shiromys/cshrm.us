/**
 * Application Nexus: webhooks CloudSourceHRM sends to the Nexus (spec section 9).
 *
 * Events: ticket.created, ticket.updated, message.created, user.deleted.
 * Body:   {event, app, timestamp, id, ...}. The Nexus then fetches details through the normal endpoints.
 * Signed: X-Signature = HMAC-SHA256 of the exact body, using the shared secret (hex, or "sha256=<hex>").
 * Retried: every event goes into an outbox table first. A failed send is retried with growing delays
 *          over about 28 hours. Sending never blocks or breaks the request that caused the event.
 */
import { createHmac } from "crypto";
import { and, asc, eq, lt, lte, sql } from "drizzle-orm";
import { db, nexusWebhookEvents, nexusWebhookSettings } from "@/lib/db";
import { decryptSecret } from "./crypto";
import { guestIdFor } from "./mappers";

export const APP_NAME = "CloudSourceHRM";

export type WebhookEvent = "ticket.created" | "ticket.updated" | "message.created" | "user.deleted";

/** Seconds to wait after failed attempt 1, 2, 3 ... Total about 27.7 hours, then the event is marked failed. */
export const RETRY_DELAYS_SECONDS = [30, 120, 600, 1800, 3600, 7200, 14400, 28800, 43200];
export const MAX_ATTEMPTS = RETRY_DELAYS_SECONDS.length + 1;
const SEND_TIMEOUT_MS = 10_000;
const CLAIM_LEASE_SECONDS = 120;

export function signBody(body: string, secret: string, style: string): string {
  const hex = createHmac("sha256", secret).update(body, "utf8").digest("hex");
  return style === "prefixed" ? `sha256=${hex}` : hex;
}

// ── settings (cached for a few seconds, so emitting an event costs no extra query) ──
interface ActiveSettings { url: string; secret: string; style: string }
let cache: { at: number; value: ActiveSettings | null } | null = null;

export function invalidateWebhookCache() { cache = null; }

export async function activeSettings(): Promise<ActiveSettings | null> {
  if (cache && Date.now() - cache.at < 10_000) return cache.value;
  let value: ActiveSettings | null = null;
  try {
    const [row] = await db.select().from(nexusWebhookSettings).where(eq(nexusWebhookSettings.id, 1));
    if (row?.url && row.secretEnc) {
      value = { url: row.url, secret: decryptSecret(row.secretEnc), style: row.signatureStyle };
    }
  } catch (e) {
    console.error("[nexus] webhook settings unreadable:", e instanceof Error ? e.message : e);
  }
  cache = { at: Date.now(), value };
  return value;
}

// ── sending ──
async function deliver(id: string): Promise<void> {
  // Claim the event so two workers never send it twice. The lease expires if this process dies.
  const claimed = await db.update(nexusWebhookEvents)
    .set({
      attempts: sql`${nexusWebhookEvents.attempts} + 1`,
      nextAttemptAt: sql`now() + make_interval(secs => ${CLAIM_LEASE_SECONDS})`,
    })
    .where(and(
      eq(nexusWebhookEvents.id, id),
      eq(nexusWebhookEvents.status, "pending"),
      lte(nexusWebhookEvents.nextAttemptAt, sql`now()`),
    ))
    .returning();
  const ev = claimed[0];
  if (!ev) return;

  const settings = await activeSettings();
  if (!settings) {
    // Webhooks were switched off or are not set up yet. Try again later without burning attempts.
    await db.update(nexusWebhookEvents)
      .set({ attempts: ev.attempts - 1, nextAttemptAt: sql`now() + interval '5 minutes'`, lastError: "Webhook address or secret not set" })
      .where(eq(nexusWebhookEvents.id, id));
    return;
  }

  const body = JSON.stringify(ev.body);
  let status: number | null = null;
  let error: string | null = null;
  try {
    const res = await fetch(settings.url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-signature": signBody(body, settings.secret, settings.style),
        "x-webhook-event": ev.event,
        "x-webhook-id": ev.id,
        "user-agent": `${APP_NAME}-Webhooks/1`,
      },
      body,
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      redirect: "manual",
    });
    status = res.status;
    if (res.status < 200 || res.status >= 300) error = `The Nexus answered HTTP ${res.status}`;
  } catch (e) {
    error = (e instanceof Error ? e.message : String(e)).slice(0, 300);
  }

  if (!error) {
    await db.update(nexusWebhookEvents)
      .set({ status: "sent", sentAt: new Date(), lastStatus: status, lastError: null })
      .where(eq(nexusWebhookEvents.id, id));
    return;
  }

  const delay = RETRY_DELAYS_SECONDS[ev.attempts - 1]; // ev.attempts already counts this try
  if (delay === undefined) {
    await db.update(nexusWebhookEvents)
      .set({ status: "failed", lastStatus: status, lastError: error })
      .where(eq(nexusWebhookEvents.id, id));
    return;
  }
  await db.update(nexusWebhookEvents)
    .set({
      nextAttemptAt: sql`now() + make_interval(secs => ${delay})`,
      lastStatus: status,
      lastError: error,
    })
    .where(eq(nexusWebhookEvents.id, id));
}

/** Send everything that is due (new events and retries). Safe to call from several places. */
export async function processDueWebhooks(limit = 25): Promise<number> {
  const due = await db.select({ id: nexusWebhookEvents.id }).from(nexusWebhookEvents)
    .where(and(eq(nexusWebhookEvents.status, "pending"), lte(nexusWebhookEvents.nextAttemptAt, sql`now()`)))
    .orderBy(asc(nexusWebhookEvents.nextAttemptAt))
    .limit(limit);
  for (const d of due) {
    try { await deliver(d.id); } catch (e) { console.error("[nexus] webhook delivery error:", e); }
  }
  if (Math.random() < 0.02) {
    void db.delete(nexusWebhookEvents)
      .where(and(eq(nexusWebhookEvents.status, "sent"), lt(nexusWebhookEvents.sentAt, sql`now() - interval '14 days'`)))
      .catch(() => {});
  }
  return due.length;
}

// ── background loop: checks for due retries every 30 seconds while the server runs ──
const g = globalThis as unknown as { _nexusWebhookTimer?: ReturnType<typeof setInterval> };

export function ensureWebhookLoop() {
  if (g._nexusWebhookTimer) return;
  g._nexusWebhookTimer = setInterval(() => {
    processDueWebhooks().catch((e) => console.error("[nexus] webhook loop error:", e));
  }, 30_000);
  g._nexusWebhookTimer.unref?.();
}

// ── emitting ──
async function emit(event: WebhookEvent, id: string, extra: Record<string, unknown> = {}): Promise<void> {
  try {
    if (!(await activeSettings())) return; // not set up: nothing to send
    const body = { event, app: APP_NAME, timestamp: new Date().toISOString(), id, ...extra };
    const [row] = await db.insert(nexusWebhookEvents).values({ event, body }).returning({ id: nexusWebhookEvents.id });
    ensureWebhookLoop();
    void deliver(row.id).catch((e) => console.error("[nexus] webhook delivery error:", e));
  } catch (e) {
    console.error("[nexus] could not queue webhook:", e instanceof Error ? e.message : e);
  }
}

/** A new ticket or support email arrived. */
export const nexusTicketCreated = (ticketId: string) => emit("ticket.created", ticketId);
/** Status, priority or assignee changed. */
export const nexusTicketUpdated = (ticketId: string) => emit("ticket.updated", ticketId);
/** The user replied, or anyone added a message. id is the message id. */
export const nexusMessageCreated = (ticketId: string, messageId: string) =>
  emit("message.created", messageId, { ticket_id: ticketId });
/** A user was removed. The Nexus then deletes everything it holds about the person. */
export const nexusUserDeleted = (userId: string, email?: string | null) =>
  emit("user.deleted", userId, {
    user_id: userId,
    previous_ids: email ? [guestIdFor(email)] : [],
  });
