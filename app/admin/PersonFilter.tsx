"use client";

import { useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";

/** Changes whose meetings are listed as soon as someone is picked. */
export function PersonFilter({ value, past, team }: { value: string; past: boolean; team: { id: string; name: string }[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [picked, setPicked] = useOptimistic(value);
  const show = (host: string) =>
    start(() => {
      setPicked(host);
      const query = new URLSearchParams({ ...(past ? { view: "past" } : {}), ...(host ? { host } : {}) }).toString();
      router.push(query ? `/admin?${query}` : "/admin");
    });
  return (
    <select className="field w-auto max-w-60" aria-label="Whose meetings" aria-busy={pending} value={picked} onChange={(e) => show(e.target.value)}>
      <option value="">Everyone</option>
      {team.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
    </select>
  );
}
