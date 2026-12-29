import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { checkCalendar } from "@/lib/calendar";
import { safeEqual } from "@/lib/crypto";
import { db } from "@/lib/db";
import { providers } from "@/lib/db/schema";
import { appUrl } from "@/lib/env";
import { publicMessage, UserError } from "@/lib/errors";
import { isProviderId, PROVIDERS, ProviderError } from "@/lib/providers";
import { currentUser, lockSetup, setupUnlocked, startSession, takeFlow } from "@/lib/session";
import { saveTokens, signIn } from "@/lib/users";

const EXPLAIN: Record<string, string> = {
  access_denied: "Sign-in was cancelled, or your organization needs an admin to approve this app first.",
  consent_required: "Your organization needs an admin to approve this app before you can sign in.",
  invalid_client: "The client secret saved in setup is wrong or has expired. An admin needs to add a new one.",
};

export async function GET(request: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  const query = request.nextUrl.searchParams;
  const flow = await takeFlow();
  try {
    const state = query.get("state");
    if (!isProviderId(provider) || !flow || flow.provider !== provider || !state || !safeEqual(state, flow.state)) {
      throw new UserError("That sign-in expired. Please try again.");
    }
    const code = query.get("code");
    if (!code) throw new UserError(EXPLAIN[query.get("error") ?? ""] ?? "Sign-in didn't finish. Please try again.");

    const [config] = await db().select().from(providers).where(eq(providers.id, provider));
    if (!config) throw new UserError("This sign-in method isn't set up.");
    const service = PROVIDERS[provider];
    const tokens = await service.exchangeCode(config, code, flow.verifier);
    if (!service.hasCalendarScope(tokens.scopes)) {
      throw new UserError("Calendar access wasn't allowed. Sign in again and tick the calendar permission, since bookings can't work without it.");
    }
    const identity = await service.identity(tokens.accessToken);

    const signedIn = await currentUser();
    if (flow.mail && signedIn && (signedIn.provider !== provider || signedIn.subject !== identity.subject)) {
      throw new UserError(`Please choose the account you signed in with: ${signedIn.email}`);
    }
    const setup = await setupUnlocked();
    const user = await signIn({ provider, identity, timeZone: flow.timeZone, setup });

    // Google only hands out a lasting token when it shows the consent screen, so ask for that once.
    if (!tokens.refreshToken && !user.refreshToken) {
      if (flow.forced) throw new UserError("Google didn't allow ongoing calendar access. Please try again.");
      return NextResponse.redirect(`${appUrl()}/api/auth/${provider}/start?consent=1&tz=${encodeURIComponent(flow.timeZone)}`);
    }
    const canSend = service.hasMailScope(tokens.scopes);
    const connected = await saveTokens(user, tokens, canSend, flow.mail);
    if (flow.mail && !canSend) throw new UserError("Permission to send email wasn't given, so nothing was turned on.");
    await startSession(user.id);
    if (setup) await lockSetup();
    const problem = await checkCalendar(connected);
    if (problem) return NextResponse.redirect(`${appUrl()}/admin/profile?error=${encodeURIComponent(problem)}`);
    return NextResponse.redirect(`${appUrl()}${setup ? "/admin/company" : flow.mail ? "/admin/profile" : "/admin"}`);
  } catch (e) {
    const message = e instanceof ProviderError && EXPLAIN[e.code] ? EXPLAIN[e.code] : publicMessage(e).message;
    const back = flow?.mail && (await currentUser()) ? "/admin/profile" : "/login";
    return NextResponse.redirect(`${appUrl()}${back}?error=${encodeURIComponent(message)}`);
  }
}
