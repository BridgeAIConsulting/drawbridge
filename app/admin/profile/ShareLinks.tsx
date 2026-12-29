"use client";

import { useState } from "react";
import { CopyButton } from "@/components/CopyButton";
import { Field, Section } from "@/components/ui";
import { cleanSource, withSource } from "@/lib/source";

export function ShareLinks({ base, me, types, team }: {
  base: string;
  me: string;
  types: { slug: string; name: string }[];
  team: { slug: string; name: string }[];
}) {
  const [typed, setTyped] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const source = cleanSource(typed);
  const mine = `${base}/${me}`;
  const links = [{ name: "All meeting types", url: mine }, ...types.map((t) => ({ name: t.name, url: `${mine}/${t.slug}` }))];
  const group = withSource(`${base}/${[me, ...picked].join("+")}`, source);
  const toggle = (slug: string) => setPicked((p) => (p.includes(slug) ? p.filter((s) => s !== slug) : [...p, slug]));
  return (
    <>
      <Section title="Links to share">
        <Field label="Where will you share it?" hint="Optional. For example, linkedin or email signature. It's added to the links below and saved with each booking, so you can see what brings people in.">
          <input className="field" maxLength={50} value={typed} onChange={(e) => setTyped(e.target.value)} />
        </Field>
        <ul className="mt-5 divide-y divide-line">
          {links.map((l) => {
            const url = withSource(l.url, source);
            return (
              <li key={l.url} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <span className="min-w-0 flex-1"><b>{l.name}</b><a className="block break-all text-soft underline" href={url} target="_blank">{url}</a></span>
                <CopyButton text={url} label="Copy link" />
              </li>
            );
          })}
        </ul>
      </Section>
      {team.length > 0 && (
        <Section title="Meet together" intro="Make a link that only offers times when all of you are free. The invitation comes from you.">
          <div className="grid sm:grid-cols-2">
            {team.map((t) => (
              <label key={t.slug} className="flex min-h-11 cursor-pointer items-center gap-3">
                <input type="checkbox" className="size-4 shrink-0 accent-accent" checked={picked.includes(t.slug)} disabled={!picked.includes(t.slug) && picked.length >= 5} onChange={() => toggle(t.slug)} />
                {t.name}
              </label>
            ))}
          </div>
          {picked.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-3 rounded-md bg-wash p-3">
              <a className="min-w-0 flex-1 break-all underline" href={group} target="_blank">{group}</a>
              <CopyButton text={group} label="Copy link" />
            </div>
          )}
        </Section>
      )}
    </>
  );
}
