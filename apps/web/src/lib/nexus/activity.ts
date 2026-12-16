/**
 * Application Nexus: what support sees as a user's "activity" (spec section 5).
 * Key events only. Payments are left out on purpose: they belong in billing.
 * Summaries are fixed sentences, so nothing a user typed (ticket titles, names) leaks into the timeline.
 */
export type ActivityType =
  | "signup" | "sign_in" | "sign_out" | "sign_in_failed" | "action"
  | "error" | "plan_change" | "payment" | "ticket" | "other";

interface Def { type: ActivityType; summary: string; area: string }

const DEFS: Record<string, Def> = {
  login:                  { type: "sign_in",     summary: "Signed in",                                  area: "account" },
  logout:                 { type: "sign_out",    summary: "Signed out",                                 area: "account" },
  register:               { type: "signup",      summary: "Created an account",                         area: "account" },
  password_changed:       { type: "action",      summary: "Changed their password",                     area: "account" },
  email_verified:         { type: "action",      summary: "Verified their email address",               area: "account" },
  requirement_sent:       { type: "action",      summary: "Sent a requirement email",                   area: "requirements" },
  hotlist_sent:           { type: "action",      summary: "Sent a hotlist",                             area: "hotlists" },
  csv_uploaded:           { type: "action",      summary: "Uploaded a CSV file of contacts",            area: "contacts" },
  tier_upgraded:          { type: "plan_change", summary: "Upgraded their plan",                        area: "billing" },
  subscription_started:   { type: "plan_change", summary: "Started a subscription",                     area: "billing" },
  subscription_cancelled: { type: "plan_change", summary: "Cancelled their subscription",               area: "billing" },
  subscription_renewed:   { type: "plan_change", summary: "Subscription renewed",                       area: "billing" },
  admin_tier_override:    { type: "plan_change", summary: "Plan changed by an administrator",           area: "billing" },
  admin_status_change:    { type: "action",      summary: "Account status changed by an administrator", area: "account" },
  ticket_created:         { type: "ticket",      summary: "Opened a support ticket",                    area: "support" },
  ticket_replied:         { type: "ticket",      summary: "Replied on a support ticket",                area: "support" },
  ticket_resolved:        { type: "ticket",      summary: "Resolved a support ticket",                  area: "support" },
};

export const ACTIVITY_TYPES = [...new Set(Object.values(DEFS).map((d) => d.type))];

/** Database event names that map to the given Nexus types (all key events when none given). */
export function eventsForTypes(types?: string[]): string[] {
  return Object.entries(DEFS)
    .filter(([, d]) => !types || types.includes(d.type))
    .map(([event]) => event);
}

/** "Chrome on Windows". Browser and system family only, never the raw user agent string. */
export function deviceFrom(ua: string | null): string | null {
  if (!ua) return null;
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\/|Opera/.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox"
    : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : null;
  const os = /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad|iOS/.test(ua) ? "iOS"
    : /Mac OS X|Macintosh/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : null;
  if (browser && os) return `${browser} on ${os}`;
  return browser ?? os;
}

export function mapActivity(row: { id: string; event: string; createdAt: Date; userAgent: string | null }) {
  const d = DEFS[row.event];
  return {
    id: row.id,
    type: d?.type ?? "other",
    occurred_at: row.createdAt.toISOString(),
    summary: d?.summary ?? "Account activity",
    area: d?.area ?? null,
    outcome: "success",
    device: deviceFrom(row.userAgent),
    country: null as string | null,
  };
}
