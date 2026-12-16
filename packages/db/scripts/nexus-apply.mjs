// Applies ONLY the Application Nexus database changes (6 new tables + 1 new column).
// Safe to run more than once. Touches nothing else. Run from packages/db with DATABASE_URL set.
import postgres from "postgres";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set in this window.");
  process.exit(1);
}

const sql = postgres(url, { max: 1, ssl: "prefer", onnotice: () => {} });

const statements = [
  `ALTER TABLE "support_tickets" ADD COLUMN IF NOT EXISTS "nexus_assignee" text`,

  `CREATE TABLE IF NOT EXISTS "nexus_audit_log" (
     "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
     "at" timestamp with time zone DEFAULT now() NOT NULL,
     "agent" varchar(128),
     "method" varchar(10) NOT NULL,
     "path" text NOT NULL,
     "status" integer NOT NULL,
     "scope" varchar(32),
     "ip" varchar(45)
   )`,
  `CREATE INDEX IF NOT EXISTS "nexus_audit_log_at_idx" ON "nexus_audit_log" USING btree ("at")`,

  `CREATE TABLE IF NOT EXISTS "nexus_idempotency" (
     "key" text PRIMARY KEY NOT NULL,
     "status" integer,
     "body" jsonb,
     "created_at" timestamp with time zone DEFAULT now() NOT NULL
   )`,
  `CREATE INDEX IF NOT EXISTS "nexus_idempotency_created_idx" ON "nexus_idempotency" USING btree ("created_at")`,

  `CREATE TABLE IF NOT EXISTS "nexus_ticket_notes" (
     "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
     "ticket_id" uuid NOT NULL,
     "author" varchar(255) NOT NULL,
     "body" text NOT NULL,
     "created_at" timestamp with time zone DEFAULT now() NOT NULL
   )`,
  `DO $$ BEGIN
     ALTER TABLE "nexus_ticket_notes"
       ADD CONSTRAINT "nexus_ticket_notes_ticket_id_support_tickets_id_fk"
       FOREIGN KEY ("ticket_id") REFERENCES "public"."support_tickets"("id")
       ON DELETE cascade ON UPDATE no action;
   EXCEPTION WHEN duplicate_object THEN NULL;
   END $$`,
  `CREATE INDEX IF NOT EXISTS "nexus_ticket_notes_ticket_idx" ON "nexus_ticket_notes" USING btree ("ticket_id")`,

  `CREATE TABLE IF NOT EXISTS "nexus_api_keys" (
     "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
     "key_hash" varchar(64) NOT NULL,
     "key_hint" varchar(32) NOT NULL,
     "created_by" varchar(255),
     "created_at" timestamp with time zone DEFAULT now() NOT NULL,
     "last_used_at" timestamp with time zone,
     "revoked_at" timestamp with time zone
   )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "nexus_api_keys_hash_idx" ON "nexus_api_keys" USING btree ("key_hash")`,

  `CREATE TABLE IF NOT EXISTS "nexus_webhook_settings" (
     "id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
     "url" text,
     "secret_enc" text,
     "signature_style" varchar(16) DEFAULT 'hex' NOT NULL,
     "updated_by" varchar(255),
     "updated_at" timestamp with time zone DEFAULT now() NOT NULL
   )`,

  `CREATE TABLE IF NOT EXISTS "nexus_webhook_events" (
     "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
     "event" varchar(40) NOT NULL,
     "body" jsonb NOT NULL,
     "status" varchar(12) DEFAULT 'pending' NOT NULL,
     "attempts" integer DEFAULT 0 NOT NULL,
     "next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
     "last_status" integer,
     "last_error" text,
     "created_at" timestamp with time zone DEFAULT now() NOT NULL,
     "sent_at" timestamp with time zone
   )`,
  `CREATE INDEX IF NOT EXISTS "nexus_webhook_events_due_idx" ON "nexus_webhook_events" USING btree ("status", "next_attempt_at")`,
  `CREATE INDEX IF NOT EXISTS "nexus_webhook_events_created_idx" ON "nexus_webhook_events" USING btree ("created_at")`,
];

try {
  await sql.begin(async (tx) => {
    for (const s of statements) await tx.unsafe(s);
  });
  const tables = await sql`
    select table_name from information_schema.tables
    where table_schema = 'public' and table_name like 'nexus\\_%' order by 1`;
  const col = await sql`
    select column_name from information_schema.columns
    where table_name = 'support_tickets' and column_name = 'nexus_assignee'`;
  console.log("Done. Nexus tables present:", tables.map((t) => t.table_name).join(", "));
  console.log("support_tickets.nexus_assignee present:", col.length === 1);
} catch (e) {
  console.error("FAILED, nothing was changed:", e.message);
  process.exitCode = 1;
} finally {
  await sql.end();
}
