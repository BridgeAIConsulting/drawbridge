import { createHash } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { randomToken } from "@/lib/crypto";
import { db } from "@/lib/db";
import { providers } from "@/lib/db/schema";
import { appUrl } from "@/lib/env";
import { isProviderId, PROVIDERS } from "@/lib/providers";
import { currentUser, saveFlow, type OAuthFlow } from "@/lib/session";
import { isTimeZone } from "@/lib/validate";

export async function GET(request: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  const [config] = isProviderId(provider) ? await db().select().from(providers).where(eq(providers.id, provider)) : [];
  if (!config) return NextResponse.redirect(`${appUrl()}/login`);

  const query = request.nextUrl.searchParams;
  // Permission to send email is only asked for when someone already signed in turns it on.
  const wanted = query.get("mail");
  const mail = (wanted === "bookings" || wanted === "reminders") && (await currentUser()) ? wanted : null;
  const timeZone = query.get("tz") ?? "";
  const flow: OAuthFlow = {
    provider,
    state: randomToken(),
    verifier: randomToken(),
    mail,
    forced: query.get("consent") === "1",
    timeZone: isTimeZone(timeZone) ? timeZone : "America/New_York",
  };
  await saveFlow(flow);
  const challenge = createHash("sha256").update(flow.verifier).digest("base64url");
  return NextResponse.redirect(
    PROVIDERS[config.id].authorizeUrl(config, { state: flow.state, challenge, mail: mail !== null, forceConsent: flow.forced }),
  );
}
