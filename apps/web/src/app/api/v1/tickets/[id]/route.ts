import { NextRequest, NextResponse } from "next/server";
import { nexusMessageCreated, nexusTicketUpdated } from "@/lib/nexus/webhooks";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { db, supportTickets, ticketReplies } from "@/lib/db";
import { eq, and } from "drizzle-orm";
import { mailercloud } from "@/lib/email/mailercloud";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function isUuid(s: string) { return UUID_RE.test(s); }

// ── GET /api/v1/tickets/[id] ──────────────────────────────────────────────────
// Fetch a single ticket with replies — only the owner can view it
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const ticket = await db.query.supportTickets.findFirst({
    where: and(
      eq(supportTickets.id, id),
      eq(supportTickets.userId, session.user.id),
    ),
    with: {
      replies: { orderBy: (r, { asc }) => [asc(r.createdAt)] },
    },
  });

  if (!ticket) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(ticket);
}

// ── POST /api/v1/tickets/[id] ─────────────────────────────────────────────────
// User adds a follow-up reply to their own ticket
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const body = await request.json();
  const { message } = body as { message?: string };
  if (!message?.trim()) return NextResponse.json({ error: "message is required" }, { status: 400 });

  // Verify ownership
  const ticket = await db.query.supportTickets.findFirst({
    where: and(
      eq(supportTickets.id, id),
      eq(supportTickets.userId, session.user.id),
    ),
  });
  if (!ticket) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (ticket.status === "closed") {
    return NextResponse.json({ error: "This ticket is closed" }, { status: 400 });
  }

  // Insert the reply
  const [reply] = await db.insert(ticketReplies).values({
    ticketId:   id,
    authorId:   session.user.id,
    authorName: session.user.name ?? "Member",
    isStaff:    false,
    body:       message.trim(),
  }).returning();

  // Bump updatedAt on the ticket + set to in_progress if it was resolved/closed
  await db.update(supportTickets)
    .set({
      updatedAt: new Date(),
      ...(ticket.status === "resolved" ? { status: "in_progress" } : {}),
    })
    .where(eq(supportTickets.id, id));
  void nexusMessageCreated(id, reply.id);
  if (ticket.status === "resolved") void nexusTicketUpdated(id);

  // Notify admin inbox
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://cloudsourcehrm.us";
  mailercloud.sendOne({
    to:       "info@cloudsourcehrm.us",
    toName:   "CloudSourceHRM Support",
    fromName: "CloudSourceHRM In-App Support",
    replyTo:  session.user.email,
    subject:  `[Reply on #${id.slice(0, 8).toUpperCase()}] ${ticket.subject}`,
    html: `
      <p><strong>${session.user.name}</strong> replied to ticket <strong>#${id.slice(0, 8).toUpperCase()}</strong>:</p>
      <blockquote style="border-left:3px solid #e2e8f0;padding:12px 16px;margin:16px 0;color:#64748b;">
        ${message.trim().replace(/\n/g, "<br>")}
      </blockquote>
      <p><a href="${appUrl}/admin/support/${id}">View & reply in admin panel →</a></p>
    `,
  }).catch((e) => console.error("[tickets/reply] Admin notification failed:", e));

  return NextResponse.json({ ok: true, reply }, { status: 201 });
}
