/**
 * Application Nexus: finding a person, registered or guest.
 *
 * A "guest" is someone who wrote to support without an account. They get a stable
 * id (g-<hash of email>). If that person later registers, the same g- id still
 * resolves, and answers with the registered user, listing the g- id in previous_ids.
 */
import { and, eq, isNull, or, sql, desc, asc, max, type SQL } from "drizzle-orm";
import { db, users, supportTickets, activityLogs } from "@/lib/db";
import type { User } from "@/lib/db";
import {
  GUEST_ID_RE, guestIdFor, normalizeEmail,
  mapGuestUser, mapRegisteredUser,
} from "./mappers";

export type NexusUser = ReturnType<typeof mapRegisteredUser> | ReturnType<typeof mapGuestUser>;

/** SQL: this ticket was raised by someone without an account, and the email matches. */
function guestTicketsForEmail(email: string): SQL {
  return and(
    isNull(supportTickets.userId),
    sql`lower(trim(${supportTickets.submitterEmail})) = ${normalizeEmail(email)}`,
  )!;
}

/** SQL: same, but matching a guest id (g-...) instead of an email. */
function guestTicketsForGuestId(guestId: string): SQL {
  const hash = guestId.slice(2);
  return and(
    isNull(supportTickets.userId),
    sql`left(encode(sha256(convert_to(lower(trim(${supportTickets.submitterEmail})), 'UTF8')), 'hex'), 16) = ${hash}`,
  )!;
}

async function guestSummary(where: SQL) {
  const [first] = await db.select({
    email: supportTickets.submitterEmail,
    createdAt: supportTickets.createdAt,
  }).from(supportTickets).where(where).orderBy(asc(supportTickets.createdAt)).limit(1);
  if (!first) return null;

  const [latest] = await db.select({
    name: supportTickets.submitterName,
    createdAt: supportTickets.createdAt,
  }).from(supportTickets).where(where).orderBy(desc(supportTickets.createdAt)).limit(1);

  return { email: first.email, name: latest.name, firstAt: first.createdAt, lastAt: latest.createdAt };
}

async function registeredByEmail(email: string): Promise<User | null> {
  const [u] = await db.select().from(users)
    .where(sql`lower(${users.email}) = ${normalizeEmail(email)}`).limit(1);
  return u ?? null;
}

async function registeredView(u: User): Promise<NexusUser> {
  const [login] = await db.select({ at: max(activityLogs.createdAt) })
    .from(activityLogs)
    .where(and(eq(activityLogs.userId, u.id), eq(activityLogs.event, "login")));
  const hasGuestHistory = await db.select({ id: supportTickets.id }).from(supportTickets)
    .where(guestTicketsForEmail(u.email)).limit(1);
  const previous = hasGuestHistory.length ? [guestIdFor(u.email)] : [];
  return mapRegisteredUser(u, login?.at ?? null, previous);
}

/** GET /users/{id}: registered user id, or a guest id (g-...). null = no record. */
export async function findUserById(id: string): Promise<NexusUser | null> {
  if (GUEST_ID_RE.test(id)) {
    const g = await guestSummary(guestTicketsForGuestId(id));
    if (!g) return null;
    const registered = await registeredByEmail(g.email);
    return registered ? registeredView(registered) : mapGuestUser(g);
  }
  const [u] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  return u ? registeredView(u) : null;
}

/** GET /users?email=: registered users first, then guests who wrote to support. */
export async function findUserByEmail(email: string): Promise<NexusUser | null> {
  const registered = await registeredByEmail(email);
  if (registered) return registeredView(registered);
  const g = await guestSummary(guestTicketsForEmail(email));
  return g ? mapGuestUser(g) : null;
}

/**
 * SQL condition for "all tickets belonging to this person".
 * Registered: tickets by user id, plus earlier tickets written as a guest with the same email.
 * Guest: tickets without an account that carry the same email.
 */
export function ticketsOfUser(user: NexusUser): SQL {
  if (user.account_type === "registered") {
    return or(eq(supportTickets.userId, user.id), guestTicketsForEmail(user.email))!;
  }
  return guestTicketsForEmail(user.email);
}
