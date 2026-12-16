/**
 * Application Nexus: encrypts the webhook secret before it is stored.
 * AES-256-GCM. The key is derived from NEXUS_ENCRYPTION_KEY, or else BETTER_AUTH_SECRET,
 * so nothing new has to be configured. If that secret is ever changed, the webhook
 * secret must be saved again on Admin > Nexus.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";

function masterKey(): Buffer {
  const base = process.env.NEXUS_ENCRYPTION_KEY || process.env.BETTER_AUTH_SECRET;
  if (!base || base.startsWith("build-time-placeholder")) {
    throw new Error("No server secret is configured (BETTER_AUTH_SECRET), so the webhook secret cannot be stored safely.");
  }
  return createHash("sha256").update("nexus-webhook-secret:" + base).digest();
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", masterKey(), iv);
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64"), c.getAuthTag().toString("base64"), ct.toString("base64")].join(":");
}

export function decryptSecret(stored: string): string {
  const [v, iv, tag, ct] = stored.split(":");
  if (v !== "v1" || !iv || !tag || !ct) throw new Error("Stored webhook secret is not readable.");
  const d = createDecipheriv("aes-256-gcm", masterKey(), Buffer.from(iv, "base64"));
  d.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(ct, "base64")), d.final()]).toString("utf8");
}
