import { and, eq, isNotNull } from "drizzle-orm";
import { decrypt, encrypt } from "./crypto";
import { db } from "./db";
import { providers, users, type User } from "./db/schema";
import { UserError } from "./errors";
import { PROVIDERS, ProviderError, type CalendarProvider } from "./providers";

export class CalendarDisconnected extends UserError {
  constructor() {
    super("This calendar isn't connected right now, so meetings can't be booked or changed.", 503);
  }
}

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
    await db().update(providers).set({ lastError: null }).where(and(eq(providers.id, config.id), isNotNull(providers.lastError)));
    return tokens.accessToken;
  } catch (e) {
    if (e instanceof ProviderError && NEEDS_SIGN_IN.includes(e.code)) {
      await db().update(users).set({ connected: false }).where(eq(users.id, user.id));
      user.connected = false;
      throw new CalendarDisconnected();
    }
    // Usually the app's client secret has expired. That affects everyone, so tell the admins.
    if (e instanceof ProviderError && ["invalid_client", "unauthorized_client"].includes(e.code)) {
      await db().update(providers).set({ lastError: e.code }).where(eq(providers.id, config.id));
    }
    throw e;
  }
}

/** Run something against the person's calendar, renewing the token once if it's rejected. */
export async function withCalendar<T>(user: User, run: (provider: CalendarProvider, token: string) => Promise<T>): Promise<T> {
  const token = await accessToken(user);
  const provider = PROVIDERS[user.provider!];
  try {
    return await run(provider, token);
  } catch (e) {
    if (!(e instanceof ProviderError && e.status === 401)) throw e;
    return run(provider, await accessToken(user, true));
  }
}
