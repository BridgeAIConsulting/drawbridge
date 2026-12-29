"use client";

import { withBase } from "@/lib/base";

/** Carries the browser's time zone along, so a new person's booking hours start in the right place. */
export function SignInButtons({ providers }: { providers: { id: string; label: string }[] }) {
  const go = (id: string) => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    window.location.assign(withBase(`/api/auth/${id}/start?${new URLSearchParams({ tz })}`));
  };
  return (
    <div className="grid gap-3">
      {providers.map((p) => <button key={p.id} className="btn" onClick={() => go(p.id)}>Continue with {p.label}</button>)}
    </div>
  );
}
