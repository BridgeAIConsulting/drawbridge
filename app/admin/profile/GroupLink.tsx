"use client";

import { useState } from "react";
import { CopyButton } from "@/components/CopyButton";

export function GroupLink({ base, me, team }: { base: string; me: string; team: { slug: string; name: string }[] }) {
  const [picked, setPicked] = useState<string[]>([]);
  const url = `${base}/${[me, ...picked].join("+")}`;
  const toggle = (slug: string) => setPicked((p) => (p.includes(slug) ? p.filter((s) => s !== slug) : [...p, slug]));
  return (
    <>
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
          <a className="min-w-0 flex-1 break-all underline" href={url} target="_blank">{url}</a>
          <CopyButton text={url} label="Copy link" />
        </div>
      )}
    </>
  );
}
