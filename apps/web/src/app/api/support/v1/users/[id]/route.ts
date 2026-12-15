import { NextResponse } from "next/server";
import { nexusRoute } from "@/lib/nexus/auth";
import { nexusError } from "@/lib/nexus/http";
import { findUserById } from "@/lib/nexus/identity";

// GET /support/v1/users/{id}: a registered member, or a guest (g-...).
// A guest id whose owner has since registered answers with the registered user
// (the g- id is listed in previous_ids).
export const GET = nexusRoute<{ id: string }>("support", async ({ params }) => {
  const user = await findUserById(params.id);
  if (!user) return nexusError(404, "not_found", "CloudSourceHRM has no record of a user with that id.");
  return NextResponse.json(user);
});
