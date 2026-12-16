import { NextRequest, NextResponse } from "next/server";
import { nexusTicketCreated } from "@/lib/nexus/webhooks";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { db, supportTickets } from "@/lib/db";
import { eq, desc } from "drizzle-orm";
import { mailercloud } from "@/lib/email/mailercloud";

// ── GET /api/v1/tickets ───────────────────────────────────────────────────────
// Returns the logged-in user's own support tickets
export async function GET(_req: NextRequest) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const tickets = await db.query.supportTickets.findMany({
    where: eq(supportTickets.userId, session.user.id),
    orderBy: [desc(supportTickets.updatedAt)],
    with: {
      replies: { orderBy: (r, { asc }) => [asc(r.createdAt)] },
    },
  });

  return NextResponse.json(tickets);
}

// ── POST /api/v1/tickets ──────────────────────────────────────────────────────
// Create a new support ticket from an authenticated user
export async function POST(request: NextRequest) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json();
  const { subject, message } = body as { subject?: string; message?: string };

  if (!subject?.trim() || !message?.trim()) {
    return NextResponse.json({ error: "subject and message are required" }, { status: 400 });
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://cloudsourcehrm.us";

  // ── 1. Create ticket ──────────────────────────────────────────────────────
  const [ticket] = await db.insert(supportTickets).values({
    userId:         session.user.id,
    source:         "in_app",
    status:         "open",
    submitterName:  session.user.name ?? "Member",
    submitterEmail: session.user.email,
    subject:        subject.trim(),
    body:           message.trim(),
  }).returning();
  void nexusTicketCreated(ticket.id);

  // ── 2. Notify admin inbox ─────────────────────────────────────────────────
  mailercloud.sendOne({
    to:       "info@cloudsourcehrm.us",
    toName:   "CloudSourceHRM Support",
    fromName: "CloudSourceHRM In-App Support",
    replyTo:  session.user.email,
    subject:  `[New Ticket #${ticket.id.slice(0, 8).toUpperCase()}] ${subject.trim()}`,
    html: `
      <p><strong>From:</strong> ${session.user.name} &lt;${session.user.email}&gt;</p>
      <p><strong>Ticket:</strong> #${ticket.id.slice(0, 8).toUpperCase()}</p>
      <p><strong>Source:</strong> In-app</p>
      <hr />
      <p>${message.trim().replace(/\n/g, "<br>")}</p>
      <p><a href="${appUrl}/admin/support/${ticket.id}">View ticket in admin panel →</a></p>
    `,
  }).catch((e) => console.error("[tickets] Admin notification failed:", e));

  // ── 3. Confirm to the user ────────────────────────────────────────────────
  mailercloud.sendOne({
    to:       session.user.email,
    toName:   session.user.name ?? "Member",
    fromName: "CloudSourceHRM Support",
    replyTo:  "info@cloudsourcehrm.us",
    subject:  `We received your ticket — #${ticket.id.slice(0, 8).toUpperCase()}`,
    html: `
      <div style="font-family:sans-serif;max-width:600px;margin:0 auto;color:#1e293b;">
        <div style="background:#1d4ed8;padding:20px 24px;border-radius:8px 8px 0 0;">
          <p style="color:white;margin:0;font-size:14px;font-weight:600;">CloudSourceHRM Support</p>
        </div>
        <div style="border:1px solid #e2e8f0;border-top:none;padding:24px;border-radius:0 0 8px 8px;">
          <p>Hi ${session.user.name ?? "there"},</p>
          <p>We've received your support ticket and will respond within 1–2 business days.</p>
          <p style="font-size:12px;color:#64748b;">Reference: <strong>#${ticket.id.slice(0, 8).toUpperCase()}</strong></p>
          <div style="background:#f8fafc;border-left:3px solid #e2e8f0;padding:16px;margin:16px 0;border-radius:0 4px 4px 0;color:#64748b;">
            <p style="margin:0 0 8px;font-weight:600;">${subject.trim()}</p>
            <p style="margin:0;">${message.trim().replace(/\n/g, "<br>")}</p>
          </div>
          <p>You can track your ticket status anytime by logging into your account and visiting <strong>Support</strong> in the sidebar.</p>
          <p>Best regards,<br/>The CloudSourceHRM Team<br/>SHIRO Technologies LLC</p>
        </div>
      </div>
    `,
  }).catch((e) => console.error("[tickets] User confirmation failed:", e));

  return NextResponse.json({ ok: true, ticketId: ticket.id }, { status: 201 });
}
