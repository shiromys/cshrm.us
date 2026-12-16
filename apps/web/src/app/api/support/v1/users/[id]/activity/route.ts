import { NextResponse } from "next/server";
import { and, eq, gte, lte, sql, inArray } from "drizzle-orm";
import { db, activityLogs } from "@/lib/db";
import { nexusRoute } from "@/lib/nexus/auth";
import { decodeCursor, encodeCursor, nexusError, parseIsoDate, parseLimit } from "@/lib/nexus/http";
import { findUserById } from "@/lib/nexus/identity";
import { ACTIVITY_TYPES, eventsForTypes, mapActivity } from "@/lib/nexus/activity";

// GET /support/v1/users/{id}/activity: key events for one person, newest first.
// Filters: since, until, type (comma list), limit, cursor. Read only.
const createdMs = sql`date_trunc('milliseconds', ${activityLogs.createdAt})`;

export const GET = nexusRoute<{ id: string }>("activity:read", async ({ request, params }) => {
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
  if (types && types.some((t) => !(ACTIVITY_TYPES as string[]).includes(t))) {
    return nexusError(400, "bad_request", `type must be one or more of: ${ACTIVITY_TYPES.join(", ")}.`);
  }

  const cursorRaw = sp.get("cursor");
  const cursor = cursorRaw ? decodeCursor(cursorRaw) : undefined;
  if (cursorRaw && !cursor) return nexusError(400, "bad_request", "cursor is not valid. Use the next_cursor from the previous page.");

  const user = await findUserById(params.id);
  if (!user) return nexusError(404, "not_found", "CloudSourceHRM has no record of a user with that id.");
  // Guests have no account, so nothing is recorded for them.
  if (user.account_type === "guest") return NextResponse.json({ items: [] });

  // event::text, so a database whose event list differs from the code never errors out.
  const events = eventsForTypes(types);
  if (!events.length) return NextResponse.json({ items: [] });

  const rows = await db.select({
    id: activityLogs.id,
    event: sql<string>`${activityLogs.event}::text`,
    createdAt: activityLogs.createdAt,
    userAgent: activityLogs.userAgent,
  }).from(activityLogs)
    .where(and(
      eq(activityLogs.userId, user.id),
      inArray(sql`${activityLogs.event}::text`, events),
      since ? gte(activityLogs.createdAt, since) : undefined,
      until ? lte(activityLogs.createdAt, until) : undefined,
      cursor
        ? sql`(${createdMs} < ${cursor.t}::timestamptz
               or (${createdMs} = ${cursor.t}::timestamptz and ${activityLogs.id}::text < ${cursor.i}))`
        : undefined,
    ))
    .orderBy(sql`${createdMs} desc`, sql`${activityLogs.id} desc`)
    .limit(limit + 1);

  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  const out: { items: ReturnType<typeof mapActivity>[]; next_cursor?: string } = { items: page.map(mapActivity) };
  if (hasMore) {
    const last = page[page.length - 1];
    out.next_cursor = encodeCursor({ t: last.createdAt.toISOString(), i: last.id });
  }
  return NextResponse.json(out);
});
