import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { nexusRoute } from "@/lib/nexus/auth";
import { nexusError } from "@/lib/nexus/http";
import { NEXUS_CAPABILITIES } from "@/lib/nexus/manifest";

// GET /support/v1/health: OK when the API is up, plus which optional parts the app offers.
export const GET = nexusRoute("support", async () => {
  try {
    await db.execute(sql`select 1`);
  } catch (e) {
    console.error("[nexus] health: database unreachable:", e);
    return nexusError(503, "database_unavailable", "CloudSourceHRM cannot reach its database right now.");
  }
  return NextResponse.json({ status: "ok", capabilities: NEXUS_CAPABILITIES });
});
