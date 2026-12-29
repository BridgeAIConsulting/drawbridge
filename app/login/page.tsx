import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Brand } from "@/components/Brand";
import { SignInButtons } from "@/components/SignInButtons";
import { getCompany, getProviders, hasAdmin } from "@/lib/company";
import { PROVIDERS } from "@/lib/providers";
import { currentUser } from "@/lib/session";
import { withBase } from "@/lib/base";

export const metadata: Metadata = { title: "Staff sign-in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  if (!error && (await currentUser())) redirect("/admin");
  const [company, providers, ready] = await Promise.all([getCompany(), getProviders(), hasAdmin()]);
  if (!ready && !error) redirect("/setup");
  return (
    <main className="mx-auto max-w-sm px-5 py-20">
      <Brand company={company} />
      <h1 className="mt-8 text-3xl font-bold">Staff sign-in</h1>
      <p className="mt-2 mb-6 text-soft">Signing in also connects your calendar, so people can book time with you.</p>
      {error && <p role="alert" className="mb-6 rounded-md border border-bad px-4 py-3 text-bad">{error.slice(0, 300)}</p>}
      <SignInButtons providers={providers.map((p) => ({ id: p.id, label: PROVIDERS[p.id].label }))} />
      {!ready && <p className="mt-6"><a className="underline" href={withBase("/setup")}>Back to setup</a></p>}
    </main>
  );
}
