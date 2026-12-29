import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { databaseUrl } from "../env";
import * as schema from "./schema";

export type Db = NodePgDatabase<typeof schema>;

// Kept on globalThis so dev-server reloads don't open a new pool each time.
const store = globalThis as unknown as { drawbridgeDb?: Db };

export function db(): Db {
  return (store.drawbridgeDb ??= drizzle(new Pool({ connectionString: databaseUrl(), max: 5 }), { schema }));
}

/** Tests swap in an in-memory database. */
export function useDb(instance: Db) {
  store.drawbridgeDb = instance;
}
