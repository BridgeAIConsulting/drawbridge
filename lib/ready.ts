/** What a new Vercel project still needs before Drawbridge can run. A database can only be added after the first deploy. */
export function missingSettings(env: Record<string, string | undefined> = process.env): ("database" | "secret")[] {
  return [
    ...(env.DATABASE_URL || env.POSTGRES_URL ? [] : ["database" as const]),
    ...((env.APP_SECRET?.length ?? 0) >= 32 ? [] : ["secret" as const]),
  ];
}
