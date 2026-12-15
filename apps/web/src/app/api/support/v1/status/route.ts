import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { nexusRoute } from "@/lib/nexus/auth";

// GET /support/v1/status: operational, degraded or outage, with a short message.
// Set NEXUS_STATUS_STATE / NEXUS_STATUS_MESSAGE to announce a known problem by hand.
export const GET = nexusRoute("support", async () => {
  let state: "operational" | "degraded" | "outage" = "operational";
  let message = "";

  const manual = process.env.NEXUS_STATUS_STATE;
  if (manual === "degraded" || manual === "outage") {
    state = manual;
    message = process.env.NEXUS_STATUS_MESSAGE ?? "";
  }

  try {
    await db.execute(sql`select 1`);
  } catch {
    state = "outage";
    message = "CloudSourceHRM cannot reach its database.";
  }

  return NextResponse.json({ state, message, updated_at: new Date().toISOString() });
});
