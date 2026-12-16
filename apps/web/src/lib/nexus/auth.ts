/**
 * Application Nexus: request guard for every /support/v1 route.
 *
 *  - Bearer key check (constant time). Two key slots per scope so a key can be
 *    rotated without downtime: set the new one in *_NEXT, switch the Nexus over,
 *    then move it into the main slot.
 *  - Optional IP allowlist (NEXUS_ALLOWED_IPS).
 *  - Audit log of every call, with the X-Nexus-Agent value.
 *  - Idempotency-Key on POST and PATCH, so a retried reply is never sent twice.
 */
import { createHash, timingSafeEqual } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { eq, lt } from "drizzle-orm";
import { db, nexusAuditLog, nexusIdempotency } from "@/lib/db";
import { nexusError } from "./http";
import { findActiveKeyId, hasActiveKey, touchKey } from "./keys";
import { ensureWebhookLoop } from "./webhooks";

export type Scope = "support" | "billing:read" | "activity:read";

const FULL_SCOPES: Scope[] = ["support", "billing:read", "activity:read"];
const READ_SCOPES: Scope[] = ["billing:read", "activity:read"];

function digest(s: string) {
  return createHash("sha256").update(s).digest();
}

function matches(given: string, expected: string | undefined): boolean {
  if (!expected) return false;
  return timingSafeEqual(digest(given), digest(expected));
}

/**
 * Keys can come from two places:
 *  1. Admin > Nexus Integration (stored hashed in the database; full access).
 *  2. Server variables, optional and kept for advanced use:
 *       NEXUS_SUPPORT_KEY  full access        NEXUS_READ_KEY  billing and activity read only
 *       *_NEXT             second slot used while rotating
 */
function envKeysConfigured(): boolean {
  return Boolean(
    process.env.NEXUS_SUPPORT_KEY || process.env.NEXUS_SUPPORT_KEY_NEXT ||
    process.env.NEXUS_READ_KEY || process.env.NEXUS_READ_KEY_NEXT,
  );
}

async function keysConfigured(): Promise<boolean> {
  return envKeysConfigured() || (await hasActiveKey());
}

async function resolveKey(given: string): Promise<{ kind: "full" | "read"; scopes: Scope[] } | null> {
  if (matches(given, process.env.NEXUS_SUPPORT_KEY) || matches(given, process.env.NEXUS_SUPPORT_KEY_NEXT)) {
    return { kind: "full", scopes: FULL_SCOPES };
  }
  if (matches(given, process.env.NEXUS_READ_KEY) || matches(given, process.env.NEXUS_READ_KEY_NEXT)) {
    return { kind: "read", scopes: READ_SCOPES };
  }
  const id = await findActiveKeyId(given);
  if (id) {
    void touchKey(id).catch((e) => console.error("[nexus] key touch failed:", e));
    return { kind: "full", scopes: FULL_SCOPES };
  }
  return null;
}

/** Spec: allow at least 60 requests a minute. Default here is 600 per key per server; over that, 429 with Retry-After. */
const RATE_LIMIT = Number(process.env.NEXUS_RATE_LIMIT_PER_MINUTE) || 600;
const windows = new Map<string, { start: number; count: number }>();

function retryAfterSeconds(bucket: string): number | null {
  const now = Date.now();
  const w = windows.get(bucket);
  if (!w || now - w.start >= 60_000) {
    windows.set(bucket, { start: now, count: 1 });
    return null;
  }
  w.count += 1;
  return w.count > RATE_LIMIT ? Math.max(1, Math.ceil((w.start + 60_000 - now) / 1000)) : null;
}

function clientIp(request: NextRequest): string | null {
  return request.headers.get("x-forwarded-for")?.split(",")[0].trim()
      ?? request.headers.get("x-real-ip")
      ?? null;
}

/** Path plus query parameter NAMES only. Values can hold personal data (e.g. ?email=). */
function auditPath(request: NextRequest): string {
  const names = [...new Set([...request.nextUrl.searchParams.keys()])];
  return request.nextUrl.pathname + (names.length ? `?${names.join("&")}` : "");
}

async function audit(entry: {
  agent: string | null; method: string; path: string; status: number;
  scope: string | null; ip: string | null;
}) {
  try {
    await db.insert(nexusAuditLog).values({
      agent: entry.agent?.slice(0, 128) ?? null,
      method: entry.method,
      path: entry.path,
      status: entry.status,
      scope: entry.scope,
      ip: entry.ip?.slice(0, 45) ?? null,
    });
  } catch (e) {
    // Never let logging break a support request.
    console.error("[nexus] audit log failed:", e);
  }
}

export interface NexusCall<P> {
  request: NextRequest;
  params: P;
  agent: string | null;
}

/**
 * Wrap a route handler. `scope` is the permission the route needs.
 * Usage:  export const GET = nexusRoute<{ id: string }>("support", async ({ params }) => ...)
 */
export function nexusRoute<P extends Record<string, string> = Record<string, never>>(
  scope: Scope,
  handler: (call: NexusCall<P>) => Promise<NextResponse>,
) {
  return async (request: NextRequest, ctx: { params: Promise<P> }): Promise<NextResponse> => {
    const method = request.method;
    const path = auditPath(request);
    const ip = clientIp(request);
    const agent = request.headers.get("x-nexus-agent");

    const finish = (res: NextResponse, keyKind: string | null) => {
      void audit({ agent, method, path, status: res.status, scope: keyKind, ip });
      return res;
    };

    // 1. Is the integration switched on?
    if (!(await keysConfigured())) {
      return finish(nexusError(503, "not_configured", "The Nexus Support API is not enabled on this app yet. Generate a key in Admin > Nexus Integration."), null);
    }

    // 2. IP allowlist (optional)
    const allowed = process.env.NEXUS_ALLOWED_IPS?.split(",").map((s) => s.trim()).filter(Boolean);
    if (allowed?.length && (!ip || !allowed.includes(ip))) {
      return finish(nexusError(403, "ip_not_allowed", "This address is not allowed to use the Support API."), null);
    }

    // 3. Bearer key
    const header = request.headers.get("authorization") ?? "";
    const given = /^Bearer\s+(.+)$/i.exec(header)?.[1]?.trim();
    const key = given ? await resolveKey(given) : null;
    if (!key) {
      return finish(nexusError(401, "unauthorized", "The API key is missing or not valid."), null);
    }
    if (!key.scopes.includes(scope)) {
      return finish(nexusError(403, "forbidden", `This key does not have the ${scope} permission.`), key.kind);
    }

    // 3b. Rate limit
    const wait = retryAfterSeconds(key.kind);
    if (wait !== null) {
      return finish(nexusError(429, "rate_limited", "Too many requests. Please slow down and try again shortly.", { "Retry-After": String(wait) }), key.kind);
    }
    ensureWebhookLoop(); // keeps webhook retries running while the Nexus is connected

    // 4. Run the handler (with idempotency for writes)
    let params = {} as P;
    try {
      params = await ctx.params;
    } catch { /* routes without segments */ }

    const idemHeader = request.headers.get("idempotency-key")?.trim();
    const isWrite = method === "POST" || method === "PATCH";

    if (!(isWrite && idemHeader)) {
      try {
        return finish(await handler({ request, params, agent }), key.kind);
      } catch (e) {
        console.error("[nexus] handler error:", e);
        return finish(nexusError(500, "server_error", "CloudSourceHRM hit an unexpected problem. Please try again."), key.kind);
      }
    }

    const idemKey = `${method}:${request.nextUrl.pathname}:${idemHeader.slice(0, 200)}`;
    const claimed = await db.insert(nexusIdempotency).values({ key: idemKey })
      .onConflictDoNothing().returning({ key: nexusIdempotency.key });

    if (claimed.length === 0) {
      const [prev] = await db.select().from(nexusIdempotency).where(eq(nexusIdempotency.key, idemKey));
      if (prev?.status != null) {
        return finish(NextResponse.json(prev.body ?? {}, { status: prev.status }), key.kind);
      }
      return finish(nexusError(409, "request_in_progress", "The same request is still being processed."), key.kind);
    }

    // Tidy up old keys now and then (kept 48 hours).
    if (Math.random() < 0.05) {
      void db.delete(nexusIdempotency)
        .where(lt(nexusIdempotency.createdAt, new Date(Date.now() - 48 * 3600 * 1000)))
        .catch((e) => console.error("[nexus] idempotency cleanup failed:", e));
    }

    let res: NextResponse;
    try {
      res = await handler({ request, params, agent });
    } catch (e) {
      console.error("[nexus] handler error:", e);
      await db.delete(nexusIdempotency).where(eq(nexusIdempotency.key, idemKey));
      return finish(nexusError(500, "server_error", "CloudSourceHRM hit an unexpected problem. Please try again."), key.kind);
    }

    if (res.status >= 500) {
      // Failed: let the retry run again.
      await db.delete(nexusIdempotency).where(eq(nexusIdempotency.key, idemKey));
    } else {
      const body = await res.clone().json().catch(() => null);
      await db.update(nexusIdempotency)
        .set({ status: res.status, body })
        .where(eq(nexusIdempotency.key, idemKey));
    }
    return finish(res, key.kind);
  };
}
