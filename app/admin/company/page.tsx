import type { Metadata } from "next";
import { ActionForm } from "@/components/ActionForm";
import { ProviderSettings } from "@/components/ProviderSettings";
import { Check, Field, Section } from "@/components/ui";
import { currentProviders } from "@/lib/calendar";
import { getCompany } from "@/lib/company";
import { requirePage } from "@/lib/session";
import { saveCompany } from "../actions";

export const metadata: Metadata = { title: "Company" };

export default async function CompanyPage() {
  await requirePage("admin");
  const [company, providers] = await Promise.all([getCompany(), currentProviders()]);
  return (
    <>
      <h1 className="pt-6 pb-8 text-4xl font-bold">Company</h1>
      <Section title="Branding" intro="Shown on booking pages and in invitations.">
        <ActionForm action={saveCompany} submit="Save" className="grid gap-5">
          <Field label="Company name"><input className="field" name="name" required maxLength={100} defaultValue={company.name} /></Field>
          <Field label="Color"><input className="field h-11 w-24 p-1" name="accent" type="color" defaultValue={company.accent} /></Field>
          <Field label="Logo" hint="PNG, JPEG or WebP, under 500 KB."><input className="field" name="logoFile" type="file" accept="image/png,image/jpeg,image/webp" /></Field>
          {company.logo && <Check name="removeLogo" label="Remove the current logo" />}
          <Field label="Office address" hint="Optional. Used for in-person meetings."><input className="field" name="address" maxLength={300} defaultValue={company.address ?? ""} /></Field>
          <Field label="Privacy policy link" hint="Optional. Shown on booking pages."><input className="field" name="privacyUrl" type="url" maxLength={500} placeholder="https://" defaultValue={company.privacyUrl ?? ""} /></Field>
          <Field label="Text at the end of every invitation" hint="Optional."><textarea className="field" name="inviteFooter" rows={3} maxLength={2000} defaultValue={company.inviteFooter ?? ""} /></Field>
        </ActionForm>
      </Section>
      <Section title="Sign-in and calendars" intro="Your company can use one or both.">
        <div className="grid gap-3">
          {(["microsoft", "google"] as const).map((id) => <ProviderSettings key={id} id={id} saved={providers.find((p) => p.id === id)} />)}
        </div>
      </Section>
    </>
  );
}
