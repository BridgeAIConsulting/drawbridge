import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { ActionForm } from "@/components/ActionForm";
import { SaveCard } from "@/components/SaveCard";
import { Check, Field, Section } from "@/components/ui";
import { db } from "@/lib/db";
import { eventTypes, users, type EventType, type User } from "@/lib/db/schema";
import { appUrl } from "@/lib/env";
import { REMINDER_TIMES } from "@/lib/reminders";
import { requirePage } from "@/lib/session";
import { deleteType, saveType } from "../actions";
import { QuestionEditor } from "./QuestionEditor";

export const metadata: Metadata = { title: "Meeting types" };

const LOCATIONS = [
  ["online", "Teams or Google Meet, with a new link for each meeting"],
  ["link", "The host's own video link, such as Zoom"],
  ["phone", "Phone (the host calls the guest)"],
  ["in_person", "In person"],
] as const;

function TypeForm({ type, team, base, count }: { type?: EventType; team: User[]; base: string; count?: number }) {
  const number = (name: string, label: string, value: number, hint?: string) => (
    <Field label={label} hint={hint}><input className="field" type="number" name={name} min={0} required defaultValue={value} /></Field>
  );
  return (
    <ActionForm action={saveType.bind(null, type?.id ?? null)} submit={type ? "Save" : "Add meeting type"} className="grid grid-cols-[minmax(0,1fr)] gap-5">
      {/* Adding one clears the fields but keeps the message that says it worked. */}
      <div key={count} className="grid grid-cols-[minmax(0,1fr)] gap-5">
        <Field label="Name"><input className="field" name="name" required maxLength={80} defaultValue={type?.name} /></Field>
        <Field label="Link" hint={type ? "Links you've already shared stop working if you change it." : "Optional. Made from the name if you leave it blank."}>
          <span className="flex items-stretch">
            <span className="flex max-w-[60%] min-w-0 items-center rounded-l-md border border-r-0 border-[#9a9fa6] bg-wash px-3 text-soft"><span className="truncate">{base}/</span></span>
            <input className="field min-w-0 flex-1 rounded-l-none" name="slug" aria-label="Link" maxLength={60} defaultValue={type?.slug} autoCapitalize="none" spellCheck={false} />
          </span>
        </Field>
        <Field label="Description" hint="Optional. Shown when booking and in the invitation."><textarea className="field" name="description" rows={2} maxLength={1000} defaultValue={type?.description ?? ""} /></Field>
        <div className="grid gap-5 sm:grid-cols-2">
          {number("duration", "Length (minutes)", type?.duration ?? 30)}
          {number("interval", "Start times every (minutes)", type?.interval ?? 30)}
          {number("bufferBefore", "Free time before (minutes)", type?.bufferBefore ?? 0)}
          {number("bufferAfter", "Free time after (minutes)", type?.bufferAfter ?? 0)}
          {number("minNoticeHours", "Minimum notice (hours)", type?.minNoticeHours ?? 12)}
          {number("maxDaysAhead", "Bookable up to (days ahead)", type?.maxDaysAhead ?? 60)}
        </div>
        <fieldset>
          <legend className="font-semibold">Ways to meet</legend>
          <p className="text-sm text-soft">Guests only see the ones their host has set up.</p>
          {LOCATIONS.map(([id, label]) => <Check key={id} name="locations" value={id} label={label} defaultChecked={type ? type.locations.includes(id) : id === "online"} />)}
        </fieldset>
        <Check name="requirePhone" label="Always ask for a phone number" defaultChecked={type?.requirePhone} />
        <QuestionEditor initial={type?.questions ?? []} />
        <fieldset>
          <legend className="font-semibold">Email reminders to guests</legend>
          <p className="text-sm text-soft">Sent from the host&rsquo;s own mailbox, once they allow it under My booking page.</p>
          <div className="mt-1 grid gap-3 sm:grid-cols-2">
            {[0, 1].map((i) => (
              <select key={i} className="field" name="reminders" aria-label={i ? "Second reminder" : "First reminder"} defaultValue={(type ? type.reminders[i] : [1440][i]) ?? ""}>
                <option value="">{i ? "No second reminder" : "No reminder"}</option>
                {REMINDER_TIMES.map(([minutes, label]) => <option key={minutes} value={minutes}>{label}</option>)}
              </select>
            ))}
          </div>
        </fieldset>
        <Field label="Invitation title" hint="You can use {meeting}, {guest}, {host} and {company}."><input className="field" name="titleTemplate" required maxLength={200} defaultValue={type?.titleTemplate ?? "{meeting}: {guest} and {host}"} /></Field>
        <Field label="Who offers this"><select className="field" name="hosts" defaultValue={type?.hostIds ? "some" : "all"}><option value="all">Everyone</option><option value="some">Only the people ticked below</option></select></Field>
        <div className="grid sm:grid-cols-2">{team.map((u) => <Check key={u.id} name="hostIds" value={u.id} label={u.name} defaultChecked={type?.hostIds?.includes(u.id)} />)}</div>
        <Check name="active" label="Open for booking" defaultChecked={type?.active ?? true} />
      </div>
    </ActionForm>
  );
}

export default async function TypesPage() {
  const me = await requirePage("admin");
  const base = `${appUrl().replace(/^https?:\/\//, "")}/${me.slug}`;
  const [types, team] = await Promise.all([
    db().select().from(eventTypes).orderBy(eventTypes.duration, eventTypes.name),
    db().select().from(users).where(eq(users.status, "active")).orderBy(users.name),
  ]);
  return (
    <>
      <h1 className="pt-6 pb-8 text-4xl font-bold">Meeting types</h1>
      <Section title="Your meeting types">
        {!types.length && <p className="text-soft">None yet. Add your first one below.</p>}
        <div className="grid gap-3">
          {types.map((t) => (
            <SaveCard key={t.id} title={t.name} detail={`${base}/${t.slug}`} note={t.active ? `${t.duration} min` : "Closed"}>
              <TypeForm type={t} team={team} base={base} />
              <ActionForm action={deleteType.bind(null, t.id)} submit="Delete" plain className="mt-4" confirm={`Delete "${t.name}"? Meetings already booked stay in the calendar, but guests won't be able to reschedule them online.`} />
            </SaveCard>
          ))}
        </div>
      </Section>
      <Section title="Add a meeting type"><TypeForm count={types.length} team={team} base={base} /></Section>
    </>
  );
}
