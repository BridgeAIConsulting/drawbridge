// Brings the database up to date. Runs before each production build on Vercel
// and each time the Docker container starts.
import path from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

if (process.env.VERCEL_ENV === "preview") {
  // Previews often share the production database, so an unmerged change must not alter it.
  console.log("Preview build: skipping database migrations");
  process.exit(0);
}
const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
if (!url && process.env.VERCEL) {
  // On Vercel the database is added after the first deploy, which shows how to do that.
  console.log("No database yet: skipping migrations");
  process.exit(0);
}
if (!url) {
  console.error("DATABASE_URL is not set. Connect a Postgres database, then try again.");
  process.exit(1);
}
const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  // Only one copy migrates at a time.
  await client.query("select pg_advisory_lock(727274)");
  await migrate(drizzle(client), { migrationsFolder: path.join(import.meta.dirname, "../drizzle") });
  console.log("Database is up to date");
} finally {
  await client.end();
}
