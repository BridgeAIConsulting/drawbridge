import { basePath } from "./base";

export function appSecret(): string {
  const secret = process.env.APP_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("APP_SECRET must be set to at least 32 random characters. Run: openssl rand -base64 32");
  }
  return secret;
}

export function databaseUrl(): string {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  return url;
}

/**
 * The site's public address. Always taken from configuration, never from the
 * request's Host header, because sign-in redirects and emailed links use it.
 */
export function appUrl(): string {
  if (process.env.APP_URL) {
    const url = process.env.APP_URL.replace(/\/+$/, "");
    if (new URL(url).pathname.replace(/\/+$/, "") !== basePath) {
      throw new Error(`APP_URL is ${url}, but this copy was built for the path "${basePath || "/"}". Build it again with the new APP_URL.`);
    }
    return url;
  }
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  if (process.env.NODE_ENV !== "production") return "http://localhost:3000";
  throw new Error("APP_URL must be set to the public address of this site");
}

export const isHttps = () => appUrl().startsWith("https://");
