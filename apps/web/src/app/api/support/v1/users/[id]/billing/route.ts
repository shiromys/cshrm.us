import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, users } from "@/lib/db";
import { nexusRoute } from "@/lib/nexus/auth";
import { nexusError } from "@/lib/nexus/http";
import { findUserById } from "@/lib/nexus/identity";
import { buildSummary, loadStripeData, stripeConfigured } from "@/lib/nexus/billing";

// GET /support/v1/users/{id}/billing: billing summary, read only, live from Stripe.
export const GET = nexusRoute<{ id: string }>("billing:read", async ({ params }) => {
  const found = await findUserById(params.id);
  if (!found) return nexusError(404, "not_found", "CloudSourceHRM has no record of a user with that id.");

  // Guests have no account, so no subscription or payments.
  if (found.account_type === "guest") {
    return NextResponse.json({
      user_id: found.id, plan: "None", plan_status: "none", billing_period: "none",
      next_renewal_at: null, current_period_end: null, amount_due: "0.00", currency: "usd",
      payment_method_type: "none", items: [], last_payment_at: null, total_paid: "0.00",
    });
  }

  const [user] = await db.select().from(users).where(eq(users.id, found.id)).limit(1);
  if (!user) return nexusError(404, "not_found", "CloudSourceHRM has no record of a user with that id.");

  if (!user.stripeCustomerId || !stripeConfigured()) return NextResponse.json(buildSummary(user, null));

  try {
    return NextResponse.json(buildSummary(user, await loadStripeData(user.stripeCustomerId)));
  } catch (e) {
    console.error("[nexus] billing lookup failed:", e instanceof Error ? e.message : e);
    return nexusError(502, "billing_unavailable", "Billing details could not be loaded from the payment provider right now. Please try again in a minute.");
  }
});
