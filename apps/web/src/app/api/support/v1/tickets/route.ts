import { NextResponse } from "next/server";
import { and, gte, ilike, isNull, or, sql, inArray, eq } from "drizzle-orm";
import { supportTickets } from "@/lib/db";
import { nexusRoute } from "@/lib/nexus/auth";
import { decodeCursor, nexusError, parseIsoDate, parseLimit } from "@/lib/nexus/http";
import { NEXUS_STATUSES, toDbStatus, type NexusStatus } from "@/lib/nexus/mappers";
import { likeEscape, listTickets } from "@/lib/nexus/tickets";

// GET /support/v1/tickets
// Filters: status (comma list allowed), assignee (id, or "none"), updated_since, q, limit, cursor.
// Newest-changed first. The list holds the ticket fields only; messages come with GET /tickets/{id}.
export const GET = nexusRoute("support", async ({ request }) => {
  const sp = request.nextUrl.searchParams;

  const limit = parseLimit(sp.get("limit"));
  if (limit === null) return nexusError(400, "bad_request", "limit must be a whole number of 1 or more.");

  const cursorRaw = sp.get("cursor");
  const cursor = cursorRaw ? decodeCursor(cursorRaw) : undefined;
  if (cursorRaw && !cursor) return nexusError(400, "bad_request", "cursor is not valid. Use the next_cursor from the previous page.");

  const since = parseIsoDate(sp.get("updated_since"));
  if (since === null) return nexusError(400, "bad_request", "updated_since must be an ISO 8601 date, for example 2026-11-17T09:30:00Z.");

  const statusRaw = sp.get("status");
  let statuses: NexusStatus[] | undefined;
  if (statusRaw) {
    const parts = statusRaw.split(",").map((s) => s.trim()).filter(Boolean);
    const bad = parts.find((s) => !NEXUS_STATUSES.includes(s as NexusStatus));
    if (bad) return nexusError(400, "bad_request", `status "${bad}" is not valid. Use open, pending, resolved or closed.`);
    statuses = parts as NexusStatus[];
  }

  const assignee = sp.get("assignee");
  const q = sp.get("q")?.trim();

  const where = and(
    statuses ? inArray(supportTickets.status, statuses.map(toDbStatus)) : undefined,
    assignee
      ? (assignee === "none" || assignee === "unassigned")
        ? isNull(supportTickets.nexusAssignee)
        : eq(supportTickets.nexusAssignee, assignee)
      : undefined,
    since ? gte(supportTickets.updatedAt, since) : undefined,
    q
      ? or(
          ilike(supportTickets.subject, `%${likeEscape(q)}%`),
          ilike(supportTickets.submitterName, `%${likeEscape(q)}%`),
          ilike(supportTickets.submitterEmail, `%${likeEscape(q)}%`),
          ilike(supportTickets.body, `%${likeEscape(q)}%`),
          sql`upper(substring(${supportTickets.id}::text, 1, 8)) = ${q.replace(/^#/, "").toUpperCase()}`,
        )
      : undefined,
  );

  return NextResponse.json(await listTickets({ where, limit, cursor }));
});
