import type { Metadata } from "next";
import { and, eq, ne } from "drizzle-orm";
import { ActionForm } from "@/components/ActionForm";
import { CopyButton } from "@/components/CopyButton";
import { Check, Field, Section } from "@/components/ui";
import { typesFor } from "@/lib/bookings";
import { appUrl } from "@/lib/env";
import { requirePage } from "@/lib/session";
import { saveProfile, signOutEverywhere, turnOffMail } from "../actions";
import { withBase } from "@/lib/base";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { GroupLink } from "./GroupLink";

export const metadata: Metadata = { title: "My booking page" };
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export default async function ProfilePage() {
  const user = await requirePage();
  const [types, team] = await Promise.all([
    typesFor(user),
    db().select().from(users).where(and(eq(users.status, "active"), ne(users.id, user.id))).orderBy(users.name),
  ]);
  const url = `${appUrl()}/${user.slug}`;
  const links = [{ name: "All meeting types", url }, ...types.map((t) => ({ name: t.name, url: `${url}/${t.slug}` }))];
  const zones = [...new Set([user.timeZone, "UTC", ...Intl.supportedValuesOf("timeZone")])].sort();
  return (
    <>
      <h1 className="pt-6 pb-8 text-4xl font-bold">My booking page</h1>
      <Section title="Links to share">
        <ul className="divide-y divide-line">
          {links.map((l) => (
            <li key={l.url} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0">
              <span className="min-w-0"><b>{l.name}</b><a className="block break-all text-soft underline" href={l.url} target="_blank">{l.url}</a></span>
              <CopyButton text={l.url} label="Copy link" />
            </li>
          ))}
        </ul>
      </Section>
      {team.length > 0 && (
        <Section title="Meet together" intro="Make a link that only offers times when all of you are free. The invitation comes from you.">
          <GroupLink base={appUrl()} me={user.slug} team={team.map(({ slug, name }) => ({ slug, name }))} />
        </Section>
      )}
      <Section title="Details and hours" intro="People can book you during these hours, except when your calendar says you're busy.">
        <ActionForm action={saveProfile} submit="Save" className="grid gap-5">
          <Field label="Name"><input className="field" name="name" required maxLength={100} defaultValue={user.name} /></Field>
          <Field label="Job title" hint="Optional. Shown on your booking page."><input className="field" name="title" maxLength={100} defaultValue={user.title ?? ""} /></Field>
          <Field label="Link name" hint={`The last part of ${url}. Links you've already shared stop working if you change it.`}><input className="field" name="slug" required maxLength={60} defaultValue={user.slug} /></Field>
          <Field label="Time zone"><select className="field" name="timeZone" defaultValue={user.timeZone}>{zones.map((z) => <option key={z} value={z}>{z.replace(/_/g, " ")}</option>)}</select></Field>
          <fieldset>
            <legend className="font-semibold">Hours</legend>
            {DAYS.map((name, day) => {
              const range = user.hours[day]?.[0];
              return (
                <div key={name} className="flex flex-wrap items-center gap-x-4 border-b border-line py-1.5">
                  <span className="w-36"><Check name={`day${day}`} label={name} defaultChecked={Boolean(range)} /></span>
                  <span className="flex items-center gap-2">
                    <input className="field w-34" type="time" name={`start${day}`} aria-label={`${name} start`} defaultValue={range?.start ?? "09:00"} /> to
                    <input className="field w-34" type="time" name={`end${day}`} aria-label={`${name} end`} defaultValue={range?.end ?? "17:00"} />
                  </span>
                </div>
              );
            })}
          </fieldset>
          <Check name="blockTentative" label="Don't offer times when I have a tentative or unanswered invitation" defaultChecked={user.blockTentative} />
          <Field label="Your own video link" hint="Optional. Such as your Zoom personal meeting link. Used by meeting types that offer it."><input className="field" name="personalLink" type="url" maxLength={500} placeholder="https://" defaultValue={user.personalLink ?? ""} /></Field>
          <Field label="Where you meet in person" hint="Optional. Leave blank to use the company's address."><input className="field" name="address" maxLength={300} defaultValue={user.address ?? ""} /></Field>
        </ActionForm>
      </Section>
      <Section title="Booking emails" intro="Meetings always appear in your calendar. You can also get an email when someone books, moves or cancels.">
        {user.mailEnabled ? (
          <><p className="mb-4">On. Emails go to {user.email}.</p><ActionForm action={turnOffMail} submit="Turn off" plain /></>
        ) : (
          <>
            <p className="mb-4">Off. Turning this on asks for one more permission: sending email as you. It&rsquo;s only used to email you.</p>
            {user.provider && <a className="btn-plain" href={withBase(`/api/auth/${user.provider}/start?mail=1&consent=1`)}>Turn on booking emails</a>}
          </>
        )}
      </Section>
      <Section title="Your account" intro={user.email}>
        <ActionForm action={signOutEverywhere} submit="Sign out on every device" plain />
      </Section>
    </>
  );
}
