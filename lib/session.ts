import { and, eq, gt, lt } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { basePath } from "./base";
import { randomToken, seal, sha256, unseal } from "./crypto";
import { db } from "./db";
import { sessions, users, type Role, type User } from "./db/schema";
import { isHttps } from "./env";
import { UserError } from "./errors";

const DAYS = 30;
// The domain may also host the company's website, so cookies get their own names and stay on our path.
const SESSION = "drawbridge_session";
const OAUTH = "drawbridge_oauth";
const SETUP = "drawbridge_setup";
const cookiePath = basePath || "/";
const cookie = (maxAge: number) => ({ httpOnly: true, sameSite: "lax" as const, secure: isHttps(), path: cookiePath, maxAge });

export async function startSession(userId: string) {
  const token = randomToken();
  await db().delete(sessions).where(lt(sessions.expiresAt, new Date()));
  await db().insert(sessions).values({ tokenHash: sha256(token), userId, expiresAt: new Date(Date.now() + DAYS * 86_400_000) });
  (await cookies()).set(SESSION, token, cookie(DAYS * 86_400));
}

export async function endSession() {
  const store = await cookies();
  const token = store.get(SESSION)?.value;
  if (token) await db().delete(sessions).where(eq(sessions.tokenHash, sha256(token)));
  store.delete({ name: SESSION, path: cookiePath });
}

export async function currentUser(): Promise<User | null> {
  const token = (await cookies()).get(SESSION)?.value;
  if (!token) return null;
  const [row] = await db()
    .select({ user: users })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, sha256(token)), gt(sessions.expiresAt, new Date()), eq(users.status, "active")));
  return row?.user ?? null;
}

const RANK: Record<Role, number> = { member: 0, manager: 1, admin: 2 };
export const atLeast = (user: User, role: Role) => RANK[user.role] >= RANK[role];

/** For pages: sends people who aren't signed in to the login page. */
export async function requirePage(role: Role = "member"): Promise<User> {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (!atLeast(user, role)) redirect("/admin");
  return user;
}

/** For server actions, which anyone can call directly, so each one has to check. */
export async function requireUser(role: Role = "member"): Promise<User> {
  const user = await currentUser();
  if (!user) throw new UserError("Please sign in again.", 401);
  if (!atLeast(user, role)) throw new UserError("You don't have permission to do that.", 403);
  return user;
}

export interface OAuthFlow {
  provider: string;
  state: string;
  verifier: string;
  /** What they're turning on, if this is about sending email. */
  mail: "bookings" | "reminders" | null;
  forced: boolean;
  timeZone: string;
}

export async function saveFlow(flow: OAuthFlow) {
  (await cookies()).set(OAUTH, seal("oauth", flow, 600), cookie(600));
}

export async function takeFlow(): Promise<OAuthFlow | null> {
  const store = await cookies();
  const flow = unseal<OAuthFlow>("oauth", store.get(OAUTH)?.value);
  store.delete({ name: OAUTH, path: cookiePath });
  return flow;
}

/** Set once someone enters APP_SECRET on the setup page. */
export async function unlockSetup() {
  (await cookies()).set(SETUP, seal("setup", { ok: true }, 3600), cookie(3600));
}
export const setupUnlocked = async () => unseal("setup", (await cookies()).get(SETUP)?.value) !== null;
export const lockSetup = async () => (await cookies()).delete({ name: SETUP, path: cookiePath });
