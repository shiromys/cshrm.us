import { NextResponse } from "next/server";
import { nexusRoute } from "@/lib/nexus/auth";
import { decodeCursor, nexusError, parseLimit } from "@/lib/nexus/http";
import { findUserById, ticketsOfUser } from "@/lib/nexus/identity";
import { listTickets } from "@/lib/nexus/tickets";

// GET /support/v1/users/{id}/tickets: all tickets from one person (limit, cursor).
// Includes tickets they wrote as a guest before registering.
export const GET = nexusRoute<{ id: string }>("support", async ({ request, params }) => {
  const sp = request.nextUrl.searchParams;

  const limit = parseLimit(sp.get("limit"));
  if (limit === null) return nexusError(400, "bad_request", "limit must be a whole number of 1 or more.");

  const cursorRaw = sp.get("cursor");
  const cursor = cursorRaw ? decodeCursor(cursorRaw) : undefined;
  if (cursorRaw && !cursor) return nexusError(400, "bad_request", "cursor is not valid. Use the next_cursor from the previous page.");

  const user = await findUserById(params.id);
  if (!user) return nexusError(404, "not_found", "CloudSourceHRM has no record of a user with that id.");

  return NextResponse.json(await listTickets({ where: ticketsOfUser(user), limit, cursor }));
});
