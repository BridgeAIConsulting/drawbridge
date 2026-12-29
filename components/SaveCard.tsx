"use client";

import { createContext, useEffect, useRef, useState } from "react";

/** Lets a form tell the card around it that something was saved. */
export const OnSaved = createContext<((message: string) => void) | null>(null);

/** A row that opens to edit. Saving closes it and says so in the row, so it's clear that it worked. */
export function SaveCard({ title, detail, note, children }: { title: string; detail: string; note: string; children: React.ReactNode }) {
  const card = useRef<HTMLDetailsElement>(null);
  const [saved, setSaved] = useState<string | null>(null);
  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => setSaved(null), 6000);
    return () => clearTimeout(timer);
  }, [saved]);
  const done = (message: string) => {
    if (!card.current) return;
    card.current.open = false;
    card.current.querySelector("summary")?.focus({ preventScroll: true });
    card.current.scrollIntoView({ block: "nearest" });
    setSaved(message);
  };
  return (
    <details ref={card} className="min-w-0 rounded-md border border-line">
      <summary className="flex min-h-14 items-center justify-between gap-4 rounded-md px-5 py-3">
        <span className="min-w-0"><b>{title}</b><span className="block truncate text-sm text-soft">{detail}</span></span>
        <span role="status" className="shrink-0">{saved ? <Done>{saved}</Done> : <span className="text-soft">{note}</span>}</span>
      </summary>
      <div className="border-t border-line p-5"><OnSaved value={done}>{children}</OnSaved></div>
    </details>
  );
}

export function Done({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2 font-semibold">
      <svg viewBox="0 0 16 16" className="size-4 shrink-0 text-accent" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m3 8.5 3.5 3.5L13 4.5" /></svg>
      {children}
    </span>
  );
}
