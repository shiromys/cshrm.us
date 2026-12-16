/** Shared by the Nexus admin API routes: admin check, and a trace of admin changes. */
import { NextRequest } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { db, nexusAuditLog } from "@/lib/db";

export type AdminSession = NonNullable<Awaited<ReturnType<typeof auth.api.getSession>>>;

export const noStore = { "Cache-Control": "no-store" };

export async function requireAdmin(): Promise<AdminSession | null> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) return null;
  if ((session.user as unknown as Record<string, string>).role !== "admin") return null;
  return session;
}

/** Same trace Nexus calls get, so admin changes show up in the activity list. */
export async function logAdminAction(request: NextRequest, session: AdminSession, what: string) {
  try {
    await db.insert(nexusAuditLog).values({
      agent: session.user.email?.slice(0, 128) ?? null,
      method: "ADMIN",
      path: what.slice(0, 200),
      status: 200,
      scope: null,
      ip: (request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? null)?.slice(0, 45) ?? null,
    });
  } catch (e) {
    console.error("[nexus] admin audit failed:", e);
  }
}
