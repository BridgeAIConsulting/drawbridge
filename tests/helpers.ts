import { PGlite } from "@electric-sql/pglite";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { vi } from "vitest";
import { encrypt } from "@/lib/crypto";
import { useDb, type Db } from "@/lib/db";
import * as schema from "@/lib/db/schema";
import { DEFAULT_HOURS } from "@/lib/slots";
import { createFakes } from "./fake-calendars.mjs";

process.env.APP_SECRET = "test-secret-that-is-at-least-32-characters";
process.env.APP_URL = "https://meet.example.com";

// Starting a database is slow, so each test file starts one and empties it between tests.
let shared: Promise<Db> | undefined;
async function start(): Promise<Db> {
  const instance = drizzle(new PGlite(), { schema });
  await migrate(instance, { migrationsFolder: "./drizzle" });
  return instance as unknown as Db;
}

export async function setup() {
  const db = await (shared ??= start());
  await db.execute(sql`truncate company, providers, users, event_types, rate_limits cascade`);
  useDb(db);
  const { state, fetch } = createFakes();
  vi.stubGlobal("fetch", fetch);
  await db.insert(schema.providers).values([
    { id: "microsoft", clientId: "ms", clientSecret: encrypt("s"), tenantId: "11111111-1111-1111-1111-111111111111" },
    { id: "google", clientId: "g", clientSecret: encrypt("s") },
  ]);
  return { db, state };
}

export async function addHost(db: Db, provider: schema.ProviderId, values: Partial<typeof schema.users.$inferInsert> = {}) {
  const [host] = await db
    .insert(schema.users)
    .values({
      email: `${provider}@example.com`, name: "Morgan Lee", slug: `host-${provider}`, status: "active", provider, subject: `${provider}-sub`,
      hours: DEFAULT_HOURS, connected: true, refreshToken: encrypt("refresh"), accessToken: encrypt("token"),
      accessExpiresAt: new Date(Date.now() + 3_600_000), ...values,
    })
    .returning();
  return host;
}

export async function addType(db: Db, values: Partial<typeof schema.eventTypes.$inferInsert> = {}) {
  const [type] = await db
    .insert(schema.eventTypes)
    .values({ name: "Review", slug: "review", locations: ["online", "phone", "link"], minNoticeHours: 0, maxDaysAhead: 30, ...values })
    .returning();
  return type;
}

export const request = (start: Date, values = {}) => ({
  start, name: "Ada Guest", email: "ada@guest.example", phone: null, notes: null, answers: {}, source: null, extraGuests: [], timeZone: "Europe/London", location: "online" as const, ...values,
});
