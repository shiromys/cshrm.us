import { NextResponse } from "next/server";
import { nexusRoute } from "@/lib/nexus/auth";
import { nexusError } from "@/lib/nexus/http";
import { findUserByEmail } from "@/lib/nexus/identity";

// GET /support/v1/users?email=: find a person by email, guests included.
// The user fields are at the top level. The same user is also under "user" and "items"
// so either reading of the spec works.
export const GET = nexusRoute("support", async ({ request }) => {
  const email = request.nextUrl.searchParams.get("email")?.trim();
  if (!email) return nexusError(400, "bad_request", "Add ?email= with the address to look up.");

  const user = await findUserByEmail(email);
  if (!user) return nexusError(404, "not_found", "CloudSourceHRM has no record of that email address.");

  return NextResponse.json({ ...user, user, items: [user] });
});
