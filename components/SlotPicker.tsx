"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { withBase } from "@/lib/base";

const dayKey = (iso: string, tz: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
const pad = (n: number) => String(n).padStart(2, "0");

export const formatDay = (iso: string, tz: string) =>
  new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "long", month: "long", day: "numeric" }).format(new Date(iso));
export const formatTime = (iso: string, tz: string) =>
  new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(new Date(iso));

/** The visitor's own time zone. Null until the page is running in their browser. */
export function useTimeZone() {
  const [tz, setTz] = useState<string | null>(null);
  useEffect(() => setTz(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"), []);
  return [tz, setTz] as const;
}

export function TimeZoneSelect({ value, onChange }: { value: string; onChange: (tz: string) => void }) {
  const zones = useMemo(() => [...new Set([value, "UTC", ...Intl.supportedValuesOf("timeZone")])].sort(), [value]);
  return (
    <label className="block text-sm text-soft">
      Times shown in
      <select className="field mt-1" value={value} onChange={(e) => onChange(e.target.value)}>
        {zones.map((z) => <option key={z} value={z}>{z.replace(/_/g, " ")}</option>)}
      </select>
    </label>
  );
}

export function SlotPicker({ query, tz, onTz, selected, onSelect, refresh = 0 }: {
  query: string;
  tz: string;
  onTz: (tz: string) => void;
  selected: string | null;
  onSelect: (slot: string | null) => void;
  /** Change this to load the times again. */
  refresh?: number;
}) {
  const [slots, setSlots] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [month, setMonth] = useState<string | null>(null);

  const load = useCallback(async () => {
    setSlots(null);
    setError(null);
    try {
      const res = await fetch(withBase(`/api/availability?${query}`));
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setSlots(data.slots);
    } catch (e) {
      setError((e instanceof Error && e.message) || "We couldn't load the available times.");
    }
  }, [query]);
  useEffect(() => void load(), [load, refresh]);

  const days = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const s of slots ?? []) map.set(dayKey(s, tz), [...(map.get(dayKey(s, tz)) ?? []), s]);
    return map;
  }, [slots, tz]);
  const keys = [...days.keys()];
  const openDay = day && days.has(day) ? day : (keys[0] ?? null);
  const openMonth = month ?? openDay?.slice(0, 7) ?? null;

  if (error) {
    return (
      <div role="alert">
        <p>{error}</p>
        <button className="btn-plain mt-4" onClick={load}>Try again</button>
      </div>
    );
  }
  if (!slots) return <p className="py-10 text-soft" role="status">Finding available times…</p>;
  if (!openMonth || !openDay) return <p className="py-10">There are no open times right now. Please check back later.</p>;

  const [year, m] = openMonth.split("-").map(Number);
  const blanks = new Date(Date.UTC(year, m - 1, 1)).getUTCDay();
  const count = new Date(Date.UTC(year, m, 0)).getUTCDate();
  const shift = (by: number) => {
    const d = new Date(Date.UTC(year, m - 1 + by, 1));
    setMonth(`${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`);
  };
  const title = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(year, m - 1, 1)));
  const arrow = "inline-grid size-11 place-items-center rounded-md hover:bg-wash disabled:opacity-25";
  const chevron = (d: string) => <svg viewBox="0 0 16 16" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;

  return (
    <div className="grid gap-x-12 gap-y-8 xl:grid-cols-[minmax(0,1fr)_17rem]">
      <div>
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold" aria-live="polite">{title}</h2>
          <div>
            <button className={arrow} aria-label="Previous month" disabled={openMonth <= keys[0].slice(0, 7)} onClick={() => shift(-1)}>{chevron("M10 3 5 8l5 5")}</button>
            <button className={arrow} aria-label="Next month" disabled={openMonth >= keys.at(-1)!.slice(0, 7)} onClick={() => shift(1)}>{chevron("m6 3 5 5-5 5")}</button>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-7 gap-1.5 text-center">
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => <div key={d} className="pb-1 text-sm text-soft">{d}</div>)}
          {Array.from({ length: blanks }, (_, i) => <div key={`b${i}`} />)}
          {Array.from({ length: count }, (_, i) => {
            const key = `${openMonth}-${pad(i + 1)}`;
            const open = days.has(key);
            const active = key === openDay;
            const label = new Intl.DateTimeFormat("en-US", { dateStyle: "full", timeZone: "UTC" }).format(new Date(`${key}T12:00:00Z`));
            return (
              <button
                key={key}
                disabled={!open}
                aria-pressed={active}
                aria-label={label}
                onClick={() => { setDay(key); onSelect(null); }}
                className={`h-11 rounded-md tabular-nums sm:h-14 sm:text-lg ${active ? "bg-accent font-bold text-onaccent" : open ? "bg-accent/10 font-semibold hover:ring-2 hover:ring-accent" : "text-[#a5a9ae]"}`}
              >
                {i + 1}
              </button>
            );
          })}
        </div>
        <div className="mt-6 max-w-xs"><TimeZoneSelect value={tz} onChange={(z) => { onTz(z); setDay(null); setMonth(null); }} /></div>
      </div>
      <div>
        <h2 className="flex min-h-11 items-center text-lg font-bold">{formatDay(days.get(openDay)![0], tz)}</h2>
        <div className="mt-3 grid max-h-[31rem] grid-cols-2 gap-2 overflow-y-auto p-0.5 [scrollbar-width:thin] sm:grid-cols-4 xl:grid-cols-2">
          {days.get(openDay)!.map((s) => (
            <button
              key={s}
              aria-pressed={s === selected}
              onClick={() => onSelect(s)}
              className={`min-h-11 rounded-md border font-semibold tabular-nums ${s === selected ? "border-accent bg-accent text-onaccent" : "border-[#9a9fa6] hover:border-accent"}`}
            >
              {formatTime(s, tz)}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
