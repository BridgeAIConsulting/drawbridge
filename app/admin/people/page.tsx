import type { Metadata } from "next";
import { ne } from "drizzle-orm";
import { ActionForm } from "@/components/ActionForm";
import { CopyButton } from "@/components/CopyButton";
import { Field, Section } from "@/components/ui";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { appUrl } from "@/lib/env";
import { requirePage } from "@/lib/session";
import { changeRole, invite, remove } from "../actions";

export const metadata: Metadata = { title: "People" };

const Roles = ({ value }: { value: string }) => (
  <select className="field" name="role" defaultValue={value} aria-label="Role">
    <option value="member">Member: own meetings</option>
    <option value="manager">Manager: everyone&rsquo;s meetings</option>
    <option value="admin">Admin: everything</option>
  </select>
);

export default async function PeoplePage() {
  const me = await requirePage("admin");
  const team = await db().select().from(users).where(ne(users.status, "disabled")).orderBy(users.name);
  return (
    <>
      <h1 className="pt-6 pb-8 text-4xl font-bold">People</h1>
      <Section title="Your team">
        <ul className="divide-y divide-line">
          {team.map((u) => (
            <li key={u.id} className="py-5 first:pt-0">
              <p className="flex flex-wrap justify-between gap-x-4"><b>{u.name}</b>
                <span className={u.status === "active" && !u.connected ? "text-bad" : "text-soft"}>{u.status === "invited" ? "Hasn't signed in yet" : u.connected ? `Calendar connected${u.remindersEnabled ? "" : ", reminders off"}` : "Calendar disconnected"}</span></p>
              <p className="mb-3 break-words text-soft">{u.email}</p>
              <div className="flex flex-wrap items-start gap-3">
                <ActionForm action={changeRole.bind(null, u.id)} submit="Save role" plain className="flex flex-wrap items-center gap-3 [&_select]:w-auto"><Roles value={u.role} /></ActionForm>
                {u.id !== me.id && <ActionForm action={remove.bind(null, u.id)} submit="Remove" plain confirm={`Remove ${u.name}? Their booking page closes and they lose access. Meetings already in their calendar stay there.`} />}
              </div>
            </li>
          ))}
        </ul>
      </Section>
      <Section title="Add someone" intro="Drawbridge doesn't email them. Send them the sign-in link yourself.">
        <ActionForm action={invite} submit="Add" className="grid gap-5">
          <div key={team.length} className="grid gap-5">
          <Field label="Name"><input className="field" name="name" required maxLength={100} /></Field>
          <Field label="Work email" hint="The address they sign in to Microsoft or Google with."><input className="field" name="email" type="email" required maxLength={200} /></Field>
          <Field label="Role"><Roles value="member" /></Field>
          </div>
        </ActionForm>
        <div className="mt-6 flex flex-wrap items-center gap-3 rounded-md bg-wash p-3"><code className="min-w-0 flex-1 text-sm break-all">{appUrl()}/login</code><CopyButton text={`${appUrl()}/login`} label="Copy sign-in link" /></div>
      </Section>
    </>
  );
}
