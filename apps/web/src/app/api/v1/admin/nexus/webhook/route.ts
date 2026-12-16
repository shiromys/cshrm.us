import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { eq } from "drizzle-orm";
import { db, nexusWebhookSettings } from "@/lib/db";
import { encryptSecret } from "@/lib/nexus/crypto";
import { invalidateWebhookCache } from "@/lib/nexus/webhooks";
import { logAdminAction, noStore, requireAdmin } from "@/lib/nexus/admin";

// Admin only. Where CloudSourceHRM sends webhooks. The secret is stored encrypted and never returned,
// except once, right after it is generated here.

const fail = (status: number, message: string) =>
  NextResponse.json({ error: message }, { status, headers: noStore });

/** https only. No addresses that point inside a private network (the server will call this address). */
function checkUrl(raw: string): string | null {
  let u: URL;
  try { u = new URL(raw); } catch { return "That is not a valid web address."; }
  if (u.protocol !== "https:") return "The webhook address must start with https://";
  const h = u.hostname.toLowerCase();
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".internal") || h.endsWith(".local") ||
      /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.)/.test(h) || h === "[::1]") {
    return "The webhook address must be a public address.";
  }
  if (raw.length > 500) return "That address is too long.";
  return null;
}

async function save(values: Partial<typeof nexusWebhookSettings.$inferInsert>, by: string | null) {
  const [row] = await db.select({ id: nexusWebhookSettings.id }).from(nexusWebhookSettings).where(eq(nexusWebhookSettings.id, 1));
  const set = { ...values, updatedBy: by, updatedAt: new Date() };
  if (row) await db.update(nexusWebhookSettings).set(set).where(eq(nexusWebhookSettings.id, 1));
  else await db.insert(nexusWebhookSettings).values({ id: 1, ...set });
  invalidateWebhookCache();
}

// PUT: save the webhook address, and optionally a secret pasted from the Nexus, and the signature format
export async function PUT(request: NextRequest) {
  const session = await requireAdmin();
  if (!session) return fail(401, "Unauthorized");

  const body = (await request.json().catch(() => ({}))) as { url?: string; secret?: string; signatureStyle?: string };
  const values: Partial<typeof nexusWebhookSettings.$inferInsert> = {};

  if (typeof body.url === "string") {
    const url = body.url.trim();
    const problem = url ? checkUrl(url) : null;
    if (problem) return fail(400, problem);
    values.url = url || null;
  }
  if (typeof body.secret === "string" && body.secret.trim()) {
    const secret = body.secret.trim();
    if (secret.length < 16 || secret.length > 256) return fail(400, "The webhook secret must be between 16 and 256 characters.");
    try { values.secretEnc = encryptSecret(secret); }
    catch (e) { return fail(500, e instanceof Error ? e.message : "The secret could not be stored."); }
  }
  if (body.signatureStyle !== undefined) {
    if (body.signatureStyle !== "hex" && body.signatureStyle !== "prefixed") return fail(400, "Signature format must be hex or prefixed.");
    values.signatureStyle = body.signatureStyle;
  }
  if (!Object.keys(values).length) return fail(400, "Nothing to save.");

  await save(values, session.user.email ?? session.user.id);
  await logAdminAction(request, session, "Webhook settings saved");
  return NextResponse.json({ ok: true }, { headers: noStore });
}

// POST: generate a new webhook secret. It is shown once, to paste into the Nexus.
export async function POST(request: NextRequest) {
  const session = await requireAdmin();
  if (!session) return fail(401, "Unauthorized");

  const secret = "whsec_" + randomBytes(24).toString("hex");
  try {
    await save({ secretEnc: encryptSecret(secret) }, session.user.email ?? session.user.id);
  } catch (e) {
    return fail(500, e instanceof Error ? e.message : "The secret could not be stored.");
  }
  await logAdminAction(request, session, "Webhook secret generated");
  return NextResponse.json({ secret }, { status: 201, headers: noStore });
}

// DELETE: switch webhooks off (address and secret are removed)
export async function DELETE(request: NextRequest) {
  const session = await requireAdmin();
  if (!session) return fail(401, "Unauthorized");

  await db.delete(nexusWebhookSettings).where(eq(nexusWebhookSettings.id, 1));
  invalidateWebhookCache();
  await logAdminAction(request, session, "Webhook switched off");
  return NextResponse.json({ ok: true }, { headers: noStore });
}
