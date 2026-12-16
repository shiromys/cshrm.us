/**
 * Application Nexus: the app's own data about one member (spec section 8).
 * Read only. Describes the account, never what the member wrote: no campaign names or subjects,
 * no email bodies, no contact lists, no uploaded files.
 */
import { and, count, desc, eq, gte, isNotNull, isNull, sql } from "drizzle-orm";
import { db, campaigns, hotlists, employerContacts, csvImportBatches, emailLogs } from "@/lib/db";
import type { User } from "@/lib/db";
import { appUrl } from "./manifest";

const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "-");
const text = (s: string | null | undefined) => (s ? s.slice(0, 200) : "-");
const label = (s: string) => s.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

export async function buildSections(user: User) {
  const since30 = new Date(Date.now() - 30 * 24 * 3600 * 1000);

  const [sent, lists, contacts, csvCount, emails, recent, batches] = await Promise.all([
    db.select({ n: count() }).from(campaigns)
      .where(and(eq(campaigns.userId, user.id), isNull(campaigns.deletedAt), sql`${campaigns.status}::text = 'sent'`)),
    db.select({ n: count() }).from(hotlists).where(and(eq(hotlists.userId, user.id), isNull(hotlists.deletedAt))),
    db.select({ n: count() }).from(employerContacts).where(eq(employerContacts.userId, user.id)),
    db.select({ n: count() }).from(csvImportBatches).where(eq(csvImportBatches.userId, user.id)),
    db.select({ n: count() }).from(emailLogs)
      .where(and(eq(emailLogs.userId, user.id), isNotNull(emailLogs.sentAt), gte(emailLogs.sentAt, since30))),
    db.select({
      status: sql<string>`${campaigns.status}::text`, target: sql<string>`${campaigns.targetType}::text`,
      sentAt: campaigns.sentAt, createdAt: campaigns.createdAt,
      total: campaigns.totalRecipients, delivered: campaigns.deliveredCount, bounced: campaigns.bouncedCount,
    }).from(campaigns)
      .where(and(eq(campaigns.userId, user.id), isNull(campaigns.deletedAt)))
      .orderBy(desc(campaigns.createdAt)).limit(10),
    db.select({
      status: sql<string>`${csvImportBatches.status}::text`, type: sql<string>`${csvImportBatches.contactType}::text`,
      rows: csvImportBatches.rowCount, valid: csvImportBatches.validRowCount,
      at: csvImportBatches.submittedAt, reason: csvImportBatches.rejectionReason,
    }).from(csvImportBatches)
      .where(eq(csvImportBatches.userId, user.id))
      .orderBy(desc(csvImportBatches.submittedAt)).limit(10),
  ]);

  const adminUrl = `${appUrl()}/admin/users`;

  return [
    {
      id: "account", title: "Account", layout: "summary", admin_url: adminUrl,
      items: [
        { label: "Plan", value: user.tier === "standard" ? "Standard" : "Free" },
        { label: "Account status", value: label(user.status) },
        { label: "Working mode", value: user.operationMode ? label(user.operationMode) : "Not chosen yet" },
        { label: "Email verified", value: user.emailVerified ? "Yes" : "No" },
        { label: "Member since", value: day(user.createdAt) },
        { label: "CHRMNEXUS jobs subscription", value: user.chrmnexusSubscribed ? "Active" : "No" },
      ],
    },
    {
      id: "usage", title: "Usage", layout: "metrics",
      metrics: [
        { label: "Requirements sent", value: String(sent[0]?.n ?? 0), unit: "" },
        { label: "Emails sent, last 30 days", value: String(emails[0]?.n ?? 0), unit: "" },
        { label: "Hotlists", value: String(lists[0]?.n ?? 0), unit: "" },
        { label: "Saved contacts", value: String(contacts[0]?.n ?? 0), unit: "" },
        { label: "CSV uploads", value: String(csvCount[0]?.n ?? 0), unit: "" },
      ],
    },
    {
      id: "campaigns", title: "Recent requirements and hotlist sends", layout: "table",
      columns: [
        { key: "date", label: "Date" }, { key: "audience", label: "Audience" }, { key: "state", label: "State" },
        { key: "recipients", label: "Recipients" }, { key: "delivered", label: "Delivered" }, { key: "bounced", label: "Bounced" },
      ],
      // A row's "status" (ok, warning, error, info) only sets its colour in the Nexus.
      rows: recent.map((c) => ({
        date: day(c.sentAt ?? c.createdAt), audience: label(c.target), state: label(c.status),
        recipients: String(c.total), delivered: String(c.delivered), bounced: String(c.bounced),
        status: c.total > 0 && c.bounced / c.total > 0.1 ? "warning" : c.status === "sent" ? "ok" : "info",
      })),
    },
    {
      id: "csv_uploads", title: "CSV uploads", layout: "table",
      columns: [
        { key: "date", label: "Date" }, { key: "type", label: "Contact type" }, { key: "rows", label: "Rows" },
        { key: "valid", label: "Valid rows" }, { key: "state", label: "Review" }, { key: "reason", label: "Reason" },
      ],
      rows: batches.map((b) => ({
        date: day(b.at), type: label(b.type), rows: String(b.rows), valid: b.valid == null ? "-" : String(b.valid),
        state: label(b.status), reason: text(b.reason),
        status: b.status === "approved" ? "ok" : b.status === "rejected" ? "error" : "warning",
      })),
    },
  ];
}
