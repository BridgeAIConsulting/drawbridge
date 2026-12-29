import { and, eq, ne, sql } from "drizzle-orm";
import { encrypt } from "./crypto";
import { db } from "./db";
import { eventTypes, sessions, users, type ProviderId, type Role, type User } from "./db/schema";
import { UserError } from "./errors";
import type { Identity, Tokens } from "./providers";
import { DEFAULT_HOURS } from "./slots";

/** Addresses the app uses itself, so no one can have them as a booking link. */
const RESERVED = ["admin", "api", "login", "logout", "logo", "m", "not-ready", "setup", "_next", "favicon.ico", "robots.txt"];

export const slugify = (s: string) =>
  s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);

export function assertSlug(slug: string) {
  if (!/^[a-z0-9]+([._-]+[a-z0-9]+)*$/.test(slug) || slug.length > 60) {
    throw new UserError("Links can only use lowercase letters, numbers, dots and dashes.");
  }
  if (RESERVED.includes(slug)) throw new UserError(`"${slug}" is reserved. Please choose another link.`);
}

/**
 * People's links come from their email address (tim.d@company.com gets /tim.d), because names repeat
 * and work addresses don't. A number is only added if two email domains share the same first part.
 */
async function freeSlug(email: string): Promise<string> {
  const root = email.split("@")[0].toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^[._-]+|[._-]+$/g, "").slice(0, 60) || "host";
  for (let n = 1; ; n++) {
    const slug = n === 1 && !RESERVED.includes(root) ? root : `${root}-${n + (n === 1 ? 1 : 0)}`;
    const [taken] = await db().select({ id: users.id }).from(users).where(eq(users.slug, slug));
    if (!taken) return slug;
  }
}

export async function inviteUser(email: string, name: string, role: Role): Promise<User> {
  const [existing] = await db().select().from(users).where(eq(users.email, email));
  if (existing && existing.status !== "disabled") throw new UserError(`${email} is already on the team.`);
  if (existing) {
    const [restored] = await db().update(users).set({ status: "invited", role }).where(eq(users.id, existing.id)).returning();
    return restored;
  }
  const [user] = await db()
    .insert(users)
    .values({ email, name, role, slug: await freeSlug(email), hours: DEFAULT_HOURS })
    .returning();
  return user;
}

/** Turn a finished Microsoft or Google sign-in into a user, or refuse it. */
export async function signIn(opts: {
  provider: ProviderId;
  identity: Identity;
  timeZone: string;
  /** The person proved they hold APP_SECRET, so they may become an admin without an invitation. */
  setup: boolean;
}): Promise<User> {
  const { provider, identity, setup } = opts;
  let [user] = await db().select().from(users).where(and(eq(users.provider, provider), eq(users.subject, identity.subject)));
  if (!user) {
    // First sign-in: match the invitation by email, then remember the account's permanent id.
    for (const email of identity.emails) {
      [user] = await db().select().from(users).where(eq(users.email, email));
      if (user) break;
    }
    if (user?.subject) throw new UserError(`${user.email} is already linked to a different account. Ask an admin for help.`, 403);
  }
  if (!user) {
    if (!setup || !identity.emails[0]) {
      throw new UserError("You haven't been invited yet. Ask an admin to add your email address, then try again.", 403);
    }
    user = await inviteUser(identity.emails[0], identity.name, "admin");
  }
  if (user.status === "disabled" && !setup) throw new UserError("Your access has been turned off. Ask an admin for help.", 403);
  const first = !user.subject;
  const [updated] = await db()
    .update(users)
    .set({
      provider,
      subject: identity.subject,
      status: "active",
      ...(first ? { name: identity.name || user.name, timeZone: opts.timeZone } : {}),
      ...(setup ? { role: "admin" as const } : {}),
    })
    .where(eq(users.id, user.id))
    .returning();
  if (setup) await ensureStarterType();
  return updated;
}

export async function saveTokens(user: User, tokens: Tokens, canSend: boolean, turnOn: "bookings" | "reminders" | null): Promise<User> {
  const needsMail = user.mailEnabled || user.remindersEnabled;
  const [updated] = await db()
    .update(users)
    .set({
      accessToken: encrypt(tokens.accessToken),
      // An ordinary sign-in may give a token that can't send email. Marking it as expired fetches one that can.
      accessExpiresAt: needsMail && !canSend ? new Date(0) : tokens.expiresAt,
      ...(tokens.refreshToken ? { refreshToken: encrypt(tokens.refreshToken) } : {}),
      ...(canSend && turnOn === "bookings" ? { mailEnabled: true } : {}),
      ...(canSend && turnOn === "reminders" ? { remindersEnabled: true } : {}),
      connected: true,
    })
    .where(eq(users.id, user.id))
    .returning();
  return updated;
}

/** Give a new install something to share straight away. */
async function ensureStarterType() {
  const [any] = await db().select({ id: eventTypes.id }).from(eventTypes).limit(1);
  if (any) return;
  await db().insert(eventTypes).values({ name: "30-minute meeting", slug: "30-minutes", locations: ["online", "phone"] }).onConflictDoNothing();
}

async function assertAnotherAdmin(userId: string) {
  const [{ others }] = await db()
    .select({ others: sql<number>`count(*)::int` })
    .from(users)
    .where(and(eq(users.role, "admin"), eq(users.status, "active"), ne(users.id, userId)));
  if (!others) throw new UserError("There has to be at least one admin. Make someone else an admin first.");
}

export async function setRole(userId: string, role: Role) {
  if (role !== "admin") await assertAnotherAdmin(userId);
  await db().update(users).set({ role }).where(eq(users.id, userId));
}

/** Ends their access, forgets their calendar tokens and takes down their booking page. Past meetings are kept. */
export async function removeUser(userId: string) {
  await assertAnotherAdmin(userId);
  await db().delete(sessions).where(eq(sessions.userId, userId));
  await db()
    .update(users)
    .set({ status: "disabled", connected: false, mailEnabled: false, remindersEnabled: null, refreshToken: null, accessToken: null, accessExpiresAt: null, provider: null, subject: null })
    .where(eq(users.id, userId));
}
