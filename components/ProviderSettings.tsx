import { saveProvider, removeProvider } from "@/app/setup/actions";
import type { Provider, ProviderId } from "@/lib/db/schema";
import { appUrl } from "@/lib/env";
import { providerProblem } from "@/lib/problems";
import { ActionForm } from "./ActionForm";
import { CopyButton } from "./CopyButton";
import { Field } from "./ui";

const STEPS: Record<ProviderId, { title: string; where: string; steps: React.ReactNode[] }> = {
  microsoft: {
    title: "Microsoft 365",
    where: "https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade",
    steps: [
      <>Open <b>App registrations</b> in Microsoft Entra and choose <b>New registration</b>.</>,
      <>Choose accounts in <b>this organizational directory only</b>. Under Redirect URI pick <b>Web</b> and paste the address below.</>,
      <>Under <b>API permissions</b>, add these Microsoft Graph <b>delegated</b> permissions: User.Read, offline_access, Calendars.ReadWrite. Add Mail.Send too if you want guest reminders or booking emails.</>,
      <>Choose <b>Grant admin consent</b>, so your team isn&rsquo;t stopped by an approval screen.</>,
      <>Under <b>Certificates &amp; secrets</b>, create a client secret and copy its <b>Value</b> (not its ID).</>,
    ],
  },
  google: {
    title: "Google Workspace",
    where: "https://console.cloud.google.com/auth/clients",
    steps: [
      <>In Google Cloud, create a project and turn on the <b>Google Calendar API</b>. Turn on the <b>Gmail API</b> too if you want guest reminders or booking emails.</>,
      <>Set up the consent screen and choose <b>Internal</b>, so only your organization can use it and Google doesn&rsquo;t need to review it.</>,
      <>Create an OAuth client of type <b>Web application</b>.</>,
      <>Under <b>Authorized redirect URIs</b>, paste the address below.</>,
      <>Copy the client ID and client secret.</>,
    ],
  },
};

export function ProviderSettings({ id, saved }: { id: ProviderId; saved?: Provider }) {
  const { title, where, steps } = STEPS[id];
  const problem = saved ? providerProblem(saved) : null;
  const redirect = `${appUrl()}/api/auth/${id}/callback`;
  return (
    <details className="rounded-md border border-line" open={Boolean(saved?.lastError)}>
      <summary className="flex min-h-14 items-center justify-between gap-4 px-5 font-bold">
        {title}
        <span className="font-normal text-soft">{saved ? (saved.lastError ? "Needs attention" : "Saved") : "Not set up"}</span>
      </summary>
      <div className="border-t border-line px-5 py-5">
        {problem && (
          <p role="alert" className="mb-5 text-bad">{problem.text}{problem.link && <> <a className="font-semibold underline" href={problem.link.href} target="_blank" rel="noopener noreferrer">{problem.link.label}</a></>}</p>
        )}
        <ol className="list-decimal space-y-2 pl-5">{steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
        <p className="mt-3"><a className="font-semibold underline" href={where} target="_blank" rel="noopener noreferrer">Open {id === "microsoft" ? "Microsoft Entra" : "Google Cloud"}</a></p>
        <div className="my-5 flex flex-wrap items-center gap-3 rounded-md bg-wash p-3">
          <code className="min-w-0 flex-1 text-sm break-all">{redirect}</code>
          <CopyButton text={redirect} />
        </div>
        <ActionForm action={saveProvider.bind(null, id)} submit={`Save ${title}`} className="grid gap-4">
          {id === "microsoft" && <Field label="Directory (tenant) ID"><input className="field" name="tenantId" required defaultValue={saved?.tenantId ?? ""} autoComplete="off" /></Field>}
          <Field label={id === "microsoft" ? "Application (client) ID" : "Client ID"}><input className="field" name="clientId" required defaultValue={saved?.clientId ?? ""} autoComplete="off" /></Field>
          <Field label="Client secret" hint={saved ? "Leave blank to keep the current one." : undefined}><input className="field" name="clientSecret" type="password" required={!saved} autoComplete="off" /></Field>
          {id === "microsoft" && <Field label="Secret expires on" hint="Optional. Admins will see a reminder 30 days before."><input className="field" name="secretExpiresOn" type="date" defaultValue={saved?.secretExpiresOn ?? ""} /></Field>}
        </ActionForm>
        {saved && (
          <ActionForm action={removeProvider.bind(null, id)} submit={`Remove ${title}`} plain className="mt-4"
            confirm={`Remove ${title}? Everyone who signs in with it will lose access, and their booking pages will stop working.`} />
        )}
      </div>
    </details>
  );
}
