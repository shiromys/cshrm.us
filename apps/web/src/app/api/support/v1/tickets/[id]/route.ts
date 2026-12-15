import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, supportTickets } from "@/lib/db";
import { nexusRoute } from "@/lib/nexus/auth";
import { UUID_RE, nexusError } from "@/lib/nexus/http";
import { NEXUS_PRIORITIES, NEXUS_STATUSES, toDbStatus, type NexusStatus } from "@/lib/nexus/mappers";
import { loadTicketDetail } from "@/lib/nexus/tickets";

const notFound = () => nexusError(404, "not_found", "CloudSourceHRM has no ticket with that id.");

// GET /support/v1/tickets/{id}: one ticket with its whole conversation inside it.
export const GET = nexusRoute<{ id: string }>("support", async ({ params }) => {
  if (!UUID_RE.test(params.id)) return notFound();
  const [ticket] = await db.select().from(supportTickets).where(eq(supportTickets.id, params.id)).limit(1);
  if (!ticket) return notFound();
  return NextResponse.json(await loadTicketDetail(ticket));
});

// PATCH /support/v1/tickets/{id}: change status, priority or assignee.
// Body: { "status"?: "...", "priority"?: "...", "assignee"?: "<support person id>" | null }
export const PATCH = nexusRoute<{ id: string }>("support", async ({ request, params }) => {
  if (!UUID_RE.test(params.id)) return notFound();

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return nexusError(400, "bad_request", "The request body must be JSON.");
  }
  if (!body || typeof body !== "object") return nexusError(400, "bad_request", "The request body must be a JSON object.");

  const [ticket] = await db.select().from(supportTickets).where(eq(supportTickets.id, params.id)).limit(1);
  if (!ticket) return notFound();

  const update: Partial<typeof supportTickets.$inferInsert> = {};

  if ("status" in body) {
    if (typeof body.status !== "string" || !NEXUS_STATUSES.includes(body.status as NexusStatus)) {
      return nexusError(400, "bad_request", "status must be open, pending, resolved or closed.");
    }
    update.status = toDbStatus(body.status as NexusStatus);
    if ((update.status === "resolved" || update.status === "closed") && !ticket.resolvedAt) {
      update.resolvedAt = new Date();
    }
  }

  if ("priority" in body) {
    if (typeof body.priority !== "string" || !(NEXUS_PRIORITIES as readonly string[]).includes(body.priority)) {
      return nexusError(400, "bad_request", "priority must be low, normal, high or urgent.");
    }
    update.priority = body.priority as (typeof NEXUS_PRIORITIES)[number];
  }

  if ("assignee" in body) {
    if (body.assignee !== null && (typeof body.assignee !== "string" || body.assignee.length > 128)) {
      return nexusError(400, "bad_request", "assignee must be a support person id, or null to clear it.");
    }
    update.nexusAssignee = body.assignee === "" ? null : (body.assignee as string | null);
  }

  if (Object.keys(update).length === 0) {
    return nexusError(400, "bad_request", "Send at least one of status, priority or assignee.");
  }

  // updated_at must change whenever the ticket changes: the Nexus skips tickets it has already seen.
  update.updatedAt = new Date();

  const [updated] = await db.update(supportTickets).set(update)
    .where(eq(supportTickets.id, params.id)).returning();
  return NextResponse.json(await loadTicketDetail(updated));
});
