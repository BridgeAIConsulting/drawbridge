import { decrypt } from "../crypto";
import type { Provider } from "../db/schema";
import { appUrl } from "../env";
import { ProviderError, type Tokens } from "./types";

export const redirectUri = (provider: string) => `${appUrl()}/api/auth/${provider}/callback`;

async function fail(res: Response, what: string, url = ""): Promise<never> {
  const text = await res.text();
  let code = String(res.status);
  try {
    const { error } = JSON.parse(text);
    code = typeof error === "string" ? error : (error?.code ?? code).toString();
    // Google answers every refusal with 403 and puts the reason further in.
    const reasons = [...(error?.errors ?? []), ...(error?.details ?? [])].map((d) => d?.reason);
    if (reasons.some((r) => r === "accessNotConfigured" || r === "SERVICE_DISABLED")) code = url.startsWith("https://gmail.") ? "mail_off" : "calendar_off";
    else if (reasons.includes("notACalendarUser")) code = "notACalendarUser";
  } catch {}
  // The response can contain guest details, so only the code goes into the message.
  throw new ProviderError(`${what} failed (${res.status} ${code})`, res.status, code);
}

export async function api<T>(what: string, accessToken: string, url: string, init: RequestInit = {}): Promise<T> {
  const attempt = () =>
    fetch(url, {
      ...init,
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json", ...init.headers },
    });
  let res = await attempt();
  // Reads are safe to repeat once if the service is briefly busy.
  if ((res.status === 429 || res.status >= 500) && (init.method ?? "GET") === "GET") {
    await new Promise((r) => setTimeout(r, Math.min(Number(res.headers.get("retry-after")) || 1, 3) * 1000));
    res = await attempt();
  }
  if (!res.ok) await fail(res, what, url);
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as T;
}

export async function tokenRequest(config: Provider, url: string, params: Record<string, string>): Promise<Tokens> {
  const res = await fetch(url, {
    method: "POST",
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: config.clientId, client_secret: decrypt(config.clientSecret), ...params }),
  });
  if (!res.ok) await fail(res, "Sign-in token request");
  const data = await res.json();
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? null,
    expiresAt: new Date(Date.now() + Number(data.expires_in) * 1000),
    scopes: String(data.scope ?? "").split(" "),
  };
}
