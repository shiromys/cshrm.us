import { NextResponse } from "next/server";
import { nexusRoute } from "@/lib/nexus/auth";
import { buildManifest } from "@/lib/nexus/manifest";

// GET /support/v1/manifest: the app describing itself.
export const GET = nexusRoute("support", async () => {
  return NextResponse.json(buildManifest());
});
