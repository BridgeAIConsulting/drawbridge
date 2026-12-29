import type { Metadata } from "next";
import { ActionForm } from "@/components/ActionForm";
import { ProviderSettings } from "@/components/ProviderSettings";
import { SignInButtons } from "@/components/SignInButtons";
import { Field, Section } from "@/components/ui";
import { currentProviders } from "@/lib/calendar";
import { hasAdmin } from "@/lib/company";
import { PROVIDERS } from "@/lib/providers";
import { setupUnlocked } from "@/lib/session";
import { unlock } from "./actions";

export const metadata: Metadata = { title: "Set up" };

export default async function SetupPage() {
  const unlocked = await setupUnlocked();
  const [saved, repair] = await Promise.all([currentProviders(), hasAdmin()]);
  return (
    <main className="mx-auto max-w-5xl px-5 py-12">
      <h1 className="text-4xl font-bold">{repair ? "Repair sign-in" : "Set up Drawbridge"}</h1>
      <p className="mt-3 max-w-2xl text-lg text-soft">
        {repair
          ? "Use this page if nobody can sign in, for example because a client secret has expired."
          : "You only do this once. You may need an IT admin for step 2."}
      </p>
      <div className="mt-10">
        {!unlocked ? (
          <Section title="1. Prove this is yours" intro="Only someone who can see this site's settings knows its secret.">
            <ActionForm action={unlock} submit="Continue" className="grid gap-4">
              <Field label="APP_SECRET" hint="The value you set when you deployed this site."><input className="field" name="secret" type="password" required autoComplete="off" /></Field>
            </ActionForm>
          </Section>
        ) : (
          <>
            <Section title="2. Connect your calendars" intro="Set up the one your company uses, or both.">
              <div className="grid gap-3">
                {(["microsoft", "google"] as const).map((id) => <ProviderSettings key={id} id={id} saved={saved.find((p) => p.id === id)} />)}
              </div>
            </Section>
            <Section title="3. Sign in" intro="You'll be the admin, and your calendar will be connected.">
              {saved.length ? <SignInButtons providers={saved.map((p) => ({ id: p.id, label: PROVIDERS[p.id].label }))} /> : <p className="text-soft">Finish step 2 first.</p>}
            </Section>
          </>
        )}
      </div>
    </main>
  );
}
