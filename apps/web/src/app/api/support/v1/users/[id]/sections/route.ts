import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, users } from "@/lib/db";
import { nexusRoute } from "@/lib/nexus/auth";
import { nexusError } from "@/lib/nexus/http";
import { findUserById } from "@/lib/nexus/identity";
import { buildSections } from "@/lib/nexus/sections";

// GET /support/v1/users/{id}/sections: CloudSourceHRM's own data about one member, in the standard layouts.
// The list is sent under both "sections" and "items" so either reading of the spec works.
export const GET = nexusRoute<{ id: string }>("support", async ({ params }) => {
  const found = await findUserById(params.id);
  if (!found) return nexusError(404, "not_found", "CloudSourceHRM has no record of a user with that id.");

  // Guests have no account data.
  if (found.account_type === "guest") return NextResponse.json({ sections: [], items: [] });

  const [user] = await db.select().from(users).where(eq(users.id, found.id)).limit(1);
  if (!user) return nexusError(404, "not_found", "CloudSourceHRM has no record of a user with that id.");

  const sections = await buildSections(user);
  return NextResponse.json({ sections, items: sections });
});
