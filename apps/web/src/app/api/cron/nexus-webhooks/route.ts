import { NextRequest, NextResponse } from "next/server";
import { verifyCronSecret } from "@/lib/utils";
import { processDueWebhooks } from "@/lib/nexus/webhooks";

// Optional: an external scheduler can call this to send due Nexus webhooks.
// (The server also checks every 30 seconds by itself.)
export async function GET(request: NextRequest) {
  if (!verifyCronSecret(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const processed = await processDueWebhooks(100);
  return NextResponse.json({ success: true, processed });
}
