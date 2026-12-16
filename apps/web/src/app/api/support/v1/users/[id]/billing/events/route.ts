import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, users } from "@/lib/db";
import { nexusRoute } from "@/lib/nexus/auth";
import { decodeCursor, encodeCursor, nexusError, parseIsoDate, parseLimit } from "@/lib/nexus/http";
import { findUserById } from "@/lib/nexus/identity";
import { BILLING_EVENT_TYPES, buildEvents, loadStripeData, stripeConfigured } from "@/lib/nexus/billing";

// GET /support/v1/users/{id}/billing/events: invoices and payments, newest first.
// Filters: since, until, type (comma list), limit, cursor. Read only.
export const GET = nexusRoute<{ id: string }>("billing:read", async ({ request, params }) => {
  const sp = request.nextUrl.searchParams;

  const limit = parseLimit(sp.get("limit"));
  if (limit === null) return nexusError(400, "bad_request", "limit must be a whole number of 1 or more.");
  const since = parseIsoDate(sp.get("since"));
  const until = parseIsoDate(sp.get("until"));
  if (since === null || until === null) {
    return nexusError(400, "bad_request", "since and until must be dates like 2026-12-01T00:00:00Z.");
  }
  const typeRaw = sp.get("type");
  const types = typeRaw ? typeRaw.split(",").map((s) => s.trim()).filter(Boolean) : undefined;
  if (types && types.some((t) => !BILLING_EVENT_TYPES.includes(t))) {
    return nexusError(400, "bad_request", `type must be one or more of: ${BILLING_EVENT_TYPES.join(", ")}.`);
  }
  const cursorRaw = sp.get("cursor");
  const cursor = cursorRaw ? decodeCursor(cursorRaw) : undefined;
  if (cursorRaw && (!cursor || !/^\d+$/.test(cursor.i))) {
    return nexusError(400, "bad_request", "cursor is not valid. Use the next_cursor from the previous page.");
  }

  const found = await findUserById(params.id);
  if (!found) return nexusError(404, "not_found", "CloudSourceHRM has no record of a user with that id.");
  if (found.account_type === "guest") return NextResponse.json({ items: [] });

  const [user] = await db.select().from(users).where(eq(users.id, found.id)).limit(1);
  if (!user) return nexusError(404, "not_found", "CloudSourceHRM has no record of a user with that id.");
  if (!user.stripeCustomerId || !stripeConfigured()) return NextResponse.json({ items: [] });

  try {
    let events = buildEvents(await loadStripeData(user.stripeCustomerId));
    if (types) events = events.filter((e) => types.includes(e.type));
    if (since) events = events.filter((e) => new Date(e.occurred_at) >= since);
    if (until) events = events.filter((e) => new Date(e.occurred_at) <= until);

    const offset = cursor ? Number(cursor.i) : 0;
    const page = events.slice(offset, offset + limit);
    const out: { items: typeof page; next_cursor?: string } = { items: page };
    if (offset + limit < events.length) {
      out.next_cursor = encodeCursor({ t: new Date().toISOString(), i: String(offset + limit) });
    }
    return NextResponse.json(out);
  } catch (e) {
    console.error("[nexus] billing events lookup failed:", e instanceof Error ? e.message : e);
    return nexusError(502, "billing_unavailable", "Payments could not be loaded from the payment provider right now. Please try again in a minute.");
  }
});
