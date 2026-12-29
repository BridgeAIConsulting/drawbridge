import { and, eq, inArray } from "drizzle-orm";
import { cache } from "react";
import { getProviders } from "./company";
import { decrypt, encrypt } from "./crypto";
import { db } from "./db";
import { providers, users, type Provider, type User } from "./db/schema";
import { UserError } from "./errors";
import { PROVIDERS, ProviderError, type CalendarProvider } from "./providers";

export class CalendarDisconnected extends UserError {
  constructor() {
    super("This calendar isn't connected right now, so meetings can't be booked or changed.", 503);
  }
}

/** The whole service is misconfigured, which guests can't fix. Admins see what to do (see lib/problems.ts). */
export class CalendarUnavailable extends UserError {
  constructor() {
    super("Online booking isn't working right now. Please contact them directly to arrange a time.", 503);
  }
}

const BAD_SECRET = ["invalid_client", "unauthorized_client"];

// The person has to sign in again. Anything else is temporary or a setup problem.
const NEEDS_SIGN_IN = ["invalid_grant", "interaction_required", "consent_required", "login_required"];

export async function accessToken(user: User, forceRefresh = false): Promise<string> {
  if (!user.provider || !user.connected || !user.refreshToken) throw new CalendarDisconnected();
  if (!forceRefresh && user.accessToken && user.accessExpiresAt && user.accessExpiresAt.getTime() > Date.now() + 60_000) {
    return decrypt(user.accessToken);
  }
  const [config] = await db().select().from(providers).where(eq(providers.id, user.provider));
  if (!config) throw new CalendarDisconnected();
  try {
    const tokens = await PROVIDERS[user.provider].refresh(config, decrypt(user.refreshToken), user.mailEnabled || user.remindersEnabled === true);
    const update = {
      accessToken: encrypt(tokens.accessToken),
      accessExpiresAt: tokens.expiresAt,
      ...(tokens.refreshToken ? { refreshToken: encrypt(tokens.refreshToken) } : {}),
    };
    await db().update(users).set(update).where(eq(users.id, user.id));
    Object.assign(user, update);
    await db().update(providers).set({ lastError: null }).where(and(eq(providers.id, config.id), inArray(providers.lastError, BAD_SECRET)));
    return tokens.accessToken;
  } catch (e) {
    if (e instanceof ProviderError && NEEDS_SIGN_IN.includes(e.code)) {
      await db().update(users).set({ connected: false }).where(eq(users.id, user.id));
      user.connected = false;
      throw new CalendarDisconnected();
    }
    // Usually the app's client secret has expired. That affects everyone, so tell the admins.
    if (e instanceof ProviderError && BAD_SECRET.includes(e.code)) {
      await db().update(providers).set({ lastError: e.code }).where(eq(providers.id, config.id));
      console.error(e);
      throw new CalendarUnavailable();
    }
    throw e;
  }
}

/** Run something against the person's calendar, renewing the token once if it's rejected. */
export async function withCalendar<T>(user: User, run: (provider: CalendarProvider, token: string) => Promise<T>): Promise<T> {
  const token = await accessToken(user);
  const provider = PROVIDERS[user.provider!];
  try {
    return await run(provider, token).catch(async (e) => {
      if (!(e instanceof ProviderError && e.status === 401)) throw e;
      return run(provider, await accessToken(user, true));
    });
  } catch (e) {
    if (!(e instanceof ProviderError && e.code === "calendar_off")) throw e;
    await db().update(providers).set({ lastError: e.code }).where(eq(providers.id, provider.id));
    console.error(e);
    throw new CalendarUnavailable();
  }
}

/**
 * Read the calendar once, so a setup mistake shows up when someone connects rather than when a guest tries to book.
 * Returns what's wrong with this person's own account. A problem that affects everyone is saved on the provider instead.
 */
export async function checkCalendar(user: User): Promise<string | null> {
  const now = new Date();
  try {
    await withCalendar(user, (p, token) => p.listEvents(token, now, new Date(now.getTime() + 3_600_000), user.timeZone));
    await db().update(providers).set({ lastError: null }).where(and(eq(providers.id, user.provider!), eq(providers.lastError, "calendar_off")));
    return null;
  } catch (e) {
    if (e instanceof CalendarUnavailable) return null;
    console.error(e);
    const label = PROVIDERS[user.provider!].label;
    if (!(e instanceof ProviderError)) return `We couldn't reach ${label} to check your calendar. Open your booking page to see whether times appear.`;
    if (e.code === "notACalendarUser") return "Google Calendar is turned off for your account, so nobody can book you. Ask your Google Workspace admin to turn it on for you, then sign in again.";
    if (e.code === "MailboxNotEnabledForRESTAPI") return "Your Microsoft account has no Exchange Online mailbox, so there's no calendar to book into. Ask your Microsoft 365 admin for a license that includes one, then sign in again.";
    return `${label} wouldn't let Drawbridge read your calendar, so nobody can book you. Ask an admin to check the calendar permissions in ${label === "Google" ? "Google Cloud" : "Microsoft Entra"}. (${e.status} ${e.code})`;
  }
}

/** While a calendar service is switched off, look again whenever staff open a page, so the warning goes away by itself. */
export async function recheckCalendars(list: Provider[]): Promise<Provider[]> {
  const off = list.filter((p) => p.lastError === "calendar_off");
  if (!off.length) return list;
  await Promise.all(off.map(async (p) => {
    const [user] = await db().select().from(users).where(and(eq(users.provider, p.id), eq(users.connected, true))).limit(1);
    if (user) await checkCalendar(user);
  }));
  return getProviders();
}

/** Sign-in services with their current state, checked at most once per page. */
export const currentProviders = cache(async () => recheckCalendars(await getProviders()));
