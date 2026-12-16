import { NextRequest, NextResponse } from "next/server";
import { and, count, desc, eq, gte, max, sql } from "drizzle-orm";
import { db, nexusAuditLog, nexusWebhookEvents, nexusWebhookSettings } from "@/lib/db";
import { activeKeyRow, generateKey, revokeActiveKey } from "@/lib/nexus/keys";
import { logAdminAction, noStore, requireAdmin } from "@/lib/nexus/admin";

// Admin only. Manages how the Application Nexus connects to CloudSourceHRM:
// the API key the Nexus uses to read support tickets, and the webhook CloudSourceHRM uses to notify the Nexus.

// GET /api/v1/admin/nexus: current state of the integration
export async function GET() {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: noStore });
  }

  const [key, recent, [settings], counts, [sentStats], recentHooks] = await Promise.all([
    activeKeyRow(),
    db.select().from(nexusAuditLog).orderBy(desc(nexusAuditLog.at)).limit(15),
    db.select().from(nexusWebhookSettings).where(eq(nexusWebhookSettings.id, 1)),
    db.select({ status: nexusWebhookEvents.status, n: count() }).from(nexusWebhookEvents).groupBy(nexusWebhookEvents.status),
    db.select({ last: max(nexusWebhookEvents.sentAt), n24: count() }).from(nexusWebhookEvents)
      .where(and(eq(nexusWebhookEvents.status, "sent"), gte(nexusWebhookEvents.sentAt, sql`now() - interval '24 hours'`))),
    db.select().from(nexusWebhookEvents).orderBy(desc(nexusWebhookEvents.createdAt)).limit(10),
  ]);
  const by = (s: string) => counts.find((c) => c.status === s)?.n ?? 0;

  return NextResponse.json({
    key: key && {
      hint: key.keyHint, createdAt: key.createdAt, createdBy: key.createdBy, lastUsedAt: key.lastUsedAt,
    },
    envKeyConfigured: Boolean(process.env.NEXUS_SUPPORT_KEY || process.env.NEXUS_SUPPORT_KEY_NEXT),
    recent: recent.map((r) => ({ at: r.at, agent: r.agent, method: r.method, path: r.path, status: r.status })),
    webhook: {
      url: settings?.url ?? null,
      secretSet: Boolean(settings?.secretEnc),   // the secret itself is never sent back
      signatureStyle: settings?.signatureStyle ?? "hex",
      active: Boolean(settings?.url && settings?.secretEnc),
      updatedAt: settings?.updatedAt ?? null,
      stats: { pending: by("pending"), failed: by("failed"), sentLast24h: sentStats?.n24 ?? 0, lastSentAt: sentStats?.last ?? null },
      recent: recentHooks.map((e) => ({
        event: e.event, status: e.status, attempts: e.attempts, lastStatus: e.lastStatus,
        lastError: e.lastError, createdAt: e.createdAt, sentAt: e.sentAt,
      })),
    },
  }, { headers: noStore });
}

// POST /api/v1/admin/nexus: generate a new key (the previous one stops working at once)
export async function POST(request: NextRequest) {
  const session = await requireAdmin();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: noStore });

  const { key, row } = await generateKey(session.user.email ?? session.user.id);
  await logAdminAction(request, session, "API key generated");
  return NextResponse.json({ key, hint: row.keyHint, createdAt: row.createdAt }, { status: 201, headers: noStore });
}

// DELETE /api/v1/admin/nexus: revoke the key (the Nexus loses access at once)
export async function DELETE(request: NextRequest) {
  const session = await requireAdmin();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: noStore });

  const revoked = await revokeActiveKey();
  if (revoked) await logAdminAction(request, session, "API key revoked");
  return NextResponse.json({ revoked }, { headers: noStore });
}
