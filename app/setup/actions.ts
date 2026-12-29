"use server";

import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { z } from "zod";
import { act, text } from "@/lib/action";
import { encrypt, safeEqual } from "@/lib/crypto";
import { db } from "@/lib/db";
import { providers, users, type ProviderId } from "@/lib/db/schema";
import { appSecret } from "@/lib/env";
import { UserError } from "@/lib/errors";
import { isProviderId } from "@/lib/providers";
import { allow, clientIp } from "@/lib/ratelimit";
import { requireUser, setupUnlocked, unlockSetup } from "@/lib/session";
import { optional, parse } from "@/lib/validate";

export const unlock = async (form: FormData) =>
  act("Unlocked", async () => {
    if (!(await allow(`setup:${clientIp(await headers())}`, 10, 900))) throw new UserError("Too many tries. Please wait 15 minutes.");
    if (!safeEqual(text(form, "secret"), appSecret())) throw new UserError("That doesn't match this site's APP_SECRET.");
    await unlockSetup();
  });

async function requireSetup() {
  if (!(await setupUnlocked())) await requireUser("admin");
}

const schema = z.object({
  clientId: z.string().trim().min(1, "Please add the client ID.").max(300),
  clientSecret: optional(1000),
  tenantId: optional(100),
  secretExpiresOn: z.union([z.literal(""), z.iso.date()]).optional().transform((s) => s || null),
});

export const saveProvider = async (id: ProviderId, form: FormData) =>
  act("Saved", async () => {
    await requireSetup();
    if (!isProviderId(id)) throw new UserError("Unknown provider.");
    const input = parse(schema, Object.fromEntries(form));
    // One specific tenant only: shared sign-in would let any organization's admin claim someone's email address.
    if (id === "microsoft" && !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(input.tenantId ?? "")) {
      throw new UserError("The directory (tenant) ID should look like 00000000-0000-0000-0000-000000000000.");
    }
    const [existing] = await db().select().from(providers).where(eq(providers.id, id));
    const clientSecret = input.clientSecret ? encrypt(input.clientSecret) : existing?.clientSecret;
    if (!clientSecret) throw new UserError("Please add the client secret.");
    const values = {
      clientId: input.clientId,
      clientSecret,
      tenantId: id === "microsoft" ? input.tenantId : null,
      secretExpiresOn: input.secretExpiresOn,
      lastError: null,
    };
    await db().insert(providers).values({ id, ...values }).onConflictDoUpdate({ target: providers.id, set: values });
  });

export const removeProvider = async (id: ProviderId) =>
  act("Removed", async () => {
    const me = await requireUser("admin");
    if (me.provider === id) throw new UserError("You sign in with this one yourself, so removing it would lock you out.");
    await db().update(users).set({ connected: false }).where(eq(users.provider, id));
    await db().delete(providers).where(eq(providers.id, id));
  });
