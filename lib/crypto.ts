import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";
import { appSecret } from "./env";

// Each use gets its own key, so a value made for one purpose is useless for another.
const deriveKey = (purpose: string) => Buffer.from(hkdfSync("sha256", appSecret(), "drawbridge", purpose, 32));

export const randomToken = () => randomBytes(32).toString("base64url");
export const sha256 = (value: string) => createHash("sha256").update(value).digest("base64url");

export function safeEqual(a: string, b: string): boolean {
  // Hash first so the comparison doesn't reveal the length.
  return timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());
}

export function encrypt(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", deriveKey("encrypt"), iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
}

export function decrypt(sealed: string): string {
  const raw = Buffer.from(sealed, "base64url");
  const decipher = createDecipheriv("aes-256-gcm", deriveKey("encrypt"), raw.subarray(0, 12), { authTagLength: 16 });
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
}

const mac = (purpose: string, value: string) =>
  createHmac("sha256", deriveKey(`sign:${purpose}`)).update(value).digest("base64url");

/** Sign a small JSON value that expires. Used for short-lived cookies. */
export function seal(purpose: string, data: object, ttlSeconds: number): string {
  const body = Buffer.from(JSON.stringify({ data, exp: Date.now() + ttlSeconds * 1000 })).toString("base64url");
  return `${body}.${mac(purpose, body)}`;
}

export function unseal<T>(purpose: string, sealed: string | undefined): T | null {
  const [body, sig] = (sealed ?? "").split(".");
  if (!body || !sig || !safeEqual(sig, mac(purpose, body))) return null;
  const { data, exp } = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  return Date.now() < exp ? (data as T) : null;
}

/** The private link a guest uses to reschedule or cancel. */
export const manageToken = (bookingId: string) => `${bookingId}.${mac("manage", bookingId)}`;

export function readManageToken(token: string): string | null {
  const [id, sig] = token.split(".");
  if (!id || !sig || !/^[0-9a-f-]{36}$/.test(id)) return null;
  return safeEqual(sig, mac("manage", id)) ? id : null;
}
