import { NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import { desc } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db, nexusAuditLog } from "@/lib/db";
import { activeKeyRow, generateKey, revokeActiveKey } from "@/lib/nexus/keys";

// Admin only. Manages the key the Application Nexus uses to read CloudSourceHRM support tickets.

type Session = Awaited<ReturnType<typeof auth.api.getSession>>;

function isAdmin(session: Session) {
  return (session?.user as unknown as Record<string, string>)?.role === "admin";
}

const noStore = { "Cache-Control": "no-store" };

async function requireAdmin() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user || !isAdmin(session)) return null;
  return session;
}

/** Same trace as Nexus calls get, so key changes show up in the activity list. */
async function logAdminAction(request: NextRequest, session: NonNullable<Session>, what: string) {
  try {
    await db.insert(nexusAuditLog).values({
      agent: session.user.email?.slice(0, 128) ?? null,
      method: "ADMIN",
      path: what,
      status: 200,
      scope: null,
      ip: (request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? null)?.slice(0, 45) ?? null,
    });
  } catch (e) {
    console.error("[nexus] admin audit failed:", e);
  }
}

// GET /api/v1/admin/nexus: current state of the integration
export async function GET() {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: noStore });
  }
  const [key, recent] = await Promise.all([
    activeKeyRow(),
    db.select().from(nexusAuditLog).orderBy(desc(nexusAuditLog.at)).limit(15),
  ]);
  return NextResponse.json({
    key: key && {
      hint: key.keyHint,
      createdAt: key.createdAt,
      createdBy: key.createdBy,
      lastUsedAt: key.lastUsedAt,
    },
    envKeyConfigured: Boolean(process.env.NEXUS_SUPPORT_KEY || process.env.NEXUS_SUPPORT_KEY_NEXT),
    recent: recent.map((r) => ({
      at: r.at, agent: r.agent, method: r.method, path: r.path, status: r.status,
    })),
  }, { headers: noStore });
}

// POST /api/v1/admin/nexus: generate a new key (the previous one stops working at once)
export async function POST(request: NextRequest) {
  const session = await requireAdmin();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: noStore });

  const { key, row } = await generateKey(session.user.email ?? session.user.id);
  await logAdminAction(request, session, "API key generated");
  return NextResponse.json(
    { key, hint: row.keyHint, createdAt: row.createdAt },
    { status: 201, headers: noStore },
  );
}

// DELETE /api/v1/admin/nexus: revoke the key (the Nexus loses access at once)
export async function DELETE(request: NextRequest) {
  const session = await requireAdmin();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: noStore });

  const revoked = await revokeActiveKey();
  if (revoked) await logAdminAction(request, session, "API key revoked");
  return NextResponse.json({ revoked }, { headers: noStore });
}
