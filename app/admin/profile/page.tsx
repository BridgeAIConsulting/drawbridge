import type { Metadata } from "next";
import { and, eq, ne } from "drizzle-orm";
import { ActionForm } from "@/components/ActionForm";
import { Check, Field, Section } from "@/components/ui";
import { typesFor } from "@/lib/bookings";
import { appUrl } from "@/lib/env";
import { requirePage } from "@/lib/session";
import { saveProfile, signOutEverywhere, setBookingEmails, setReminders } from "../actions";
import { TurnOnMail } from "@/components/MailSwitch";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { ShareLinks } from "./ShareLinks";

export const metadata: Metadata = { title: "My booking page" };
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await requirePage();
  const { error } = await searchParams;
  const [types, team] = await Promise.all([
    typesFor(user),
    db().select().from(users).where(and(eq(users.status, "active"), ne(users.id, user.id))).orderBy(users.name),
  ]);
  const url = `${appUrl()}/${user.slug}`;
  const zones = [...new Set([user.timeZone, "UTC", ...Intl.supportedValuesOf("timeZone")])].sort();
  return (
    <>
      <h1 className="pt-6 pb-8 text-4xl font-bold">My booking page</h1>
      {error && <p role="alert" className="mb-6 rounded-md border border-bad px-4 py-3 text-bad">{error}</p>}
      <ShareLinks
        base={appUrl()}
        me={user.slug}
        types={types.map(({ slug, name }) => ({ slug, name }))}
        team={team.map(({ slug, name }) => ({ slug, name }))}
      />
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
      <Section title="Reminders to your guests" intro="Sent from your own mailbox, so replies come to you. Admins choose when they go out.">
        <p className="mb-4">{user.remindersEnabled ? "On. Guests get an email before each meeting." : `Off. Your guests won't get reminders.${user.mailEnabled ? "" : " Turning this on asks for permission to send email as you."}`}</p>
        {user.remindersEnabled ? <ActionForm action={setReminders.bind(null, false)} submit="Turn off" plain /> : <TurnOnMail user={user} kind="reminders" label="Turn on reminders" action={setReminders.bind(null, true)} />}
      </Section>
      <Section title="Booking emails" intro="Meetings always appear in your calendar. You can also get an email when someone books, moves or cancels.">
        <p className="mb-4">{user.mailEnabled ? `On. Emails go to ${user.email}.` : `Off.${user.remindersEnabled ? "" : " Turning this on asks for permission to send email as you. These emails only go to you."}`}</p>
        {user.mailEnabled ? <ActionForm action={setBookingEmails.bind(null, false)} submit="Turn off" plain /> : <TurnOnMail user={user} kind="bookings" label="Turn on booking emails" action={setBookingEmails.bind(null, true)} />}
      </Section>
      <Section title="Your account" intro={user.email}>
        <ActionForm action={signOutEverywhere} submit="Sign out on every device" plain />
      </Section>
    </>
  );
}
