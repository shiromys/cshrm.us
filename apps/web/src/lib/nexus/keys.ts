/**
 * Application Nexus: API keys created from Admin > Nexus Integration.
 * Only a SHA-256 hash is stored. The key is shown once, when it is generated.
 */
import { createHash, randomBytes } from "crypto";
import { and, eq, isNull, or, lt, sql } from "drizzle-orm";
import { db, nexusApiKeys } from "@/lib/db";

export function hashKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

/** A new random key: "nxs_" plus 64 hex characters (256 bits). */
export function newKey(): { key: string; hash: string; hint: string } {
  const key = "nxs_" + randomBytes(32).toString("hex");
  return { key, hash: hashKey(key), hint: `${key.slice(0, 8)}...${key.slice(-4)}` };
}

export async function activeKeyRow() {
  const [row] = await db.select().from(nexusApiKeys).where(isNull(nexusApiKeys.revokedAt)).limit(1);
  return row ?? null;
}

export async function hasActiveKey(): Promise<boolean> {
  return (await activeKeyRow()) !== null;
}

/** Id of the active key row matching this key, or null. */
export async function findActiveKeyId(given: string): Promise<string | null> {
  const [row] = await db.select({ id: nexusApiKeys.id }).from(nexusApiKeys)
    .where(and(eq(nexusApiKeys.keyHash, hashKey(given)), isNull(nexusApiKeys.revokedAt)))
    .limit(1);
  return row?.id ?? null;
}

/** Record that the key was used, at most once a minute. */
export async function touchKey(id: string): Promise<void> {
  await db.update(nexusApiKeys)
    .set({ lastUsedAt: new Date() })
    .where(and(
      eq(nexusApiKeys.id, id),
      or(isNull(nexusApiKeys.lastUsedAt), lt(nexusApiKeys.lastUsedAt, sql`now() - interval '1 minute'`)),
    ));
}

/** Revoke any active key, then create a new one. Returns the key (shown once). */
export async function generateKey(createdBy: string | null) {
  const k = newKey();
  const row = await db.transaction(async (tx) => {
    await tx.update(nexusApiKeys).set({ revokedAt: new Date() }).where(isNull(nexusApiKeys.revokedAt));
    const [created] = await tx.insert(nexusApiKeys)
      .values({ keyHash: k.hash, keyHint: k.hint, createdBy: createdBy?.slice(0, 255) ?? null })
      .returning();
    return created;
  });
  return { key: k.key, row };
}

export async function revokeActiveKey(): Promise<boolean> {
  const res = await db.update(nexusApiKeys).set({ revokedAt: new Date() })
    .where(isNull(nexusApiKeys.revokedAt)).returning({ id: nexusApiKeys.id });
  return res.length > 0;
}
