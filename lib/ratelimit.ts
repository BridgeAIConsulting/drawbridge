import { lt, sql } from "drizzle-orm";
import { basePath } from "./base";
import { db } from "./db";
import { rateLimits } from "./db/schema";
import { sha256 } from "./crypto";

/** Counts a hit and says whether it's still within the limit. Keys are hashed so no addresses are stored. */
export async function allow(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  const resetAt = new Date(Date.now() + windowSeconds * 1000);
  const [row] = await db()
    .insert(rateLimits)
    .values({ key: sha256(key), count: 1, resetAt })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        count: sql`case when ${rateLimits.resetAt} < now() then 1 else ${rateLimits.count} + 1 end`,
        resetAt: sql`case when ${rateLimits.resetAt} < now() then excluded.reset_at else ${rateLimits.resetAt} end`,
      },
    })
    .returning({ count: rateLimits.count });
  if (Math.random() < 0.01) await db().delete(rateLimits).where(lt(rateLimits.resetAt, new Date()));
  return row.count <= limit;
}

/** Behind a company website, many visitors can arrive from the website's one address, so allow for that. */
export const perVisitor = (limit: number) => (basePath ? limit * 10 : limit);

export function clientIp(headers: Headers): string {
  return headers.get("x-real-ip") ?? headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
}
