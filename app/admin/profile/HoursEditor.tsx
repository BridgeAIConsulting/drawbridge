"use client";

import { useState } from "react";
import type { WeeklyHours } from "@/lib/db/schema";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MAX = 6;
const icon = "grid size-11 shrink-0 place-items-center rounded-md text-soft hover:bg-wash hover:text-ink";
type Block = { id: number; start: string; end: string };

let next = 0;
const block = (start: string, end: string): Block => ({ id: next++, start, end });
/** An hour's gap after the last block, or blank if the day is nearly over. */
function following(blocks: Block[]): Block {
  const [h, m] = (blocks.at(-1)?.end || "23:00").split(":").map(Number);
  const at = (hour: number) => `${String(hour).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  return h <= 21 ? block(at(h + 1), at(h + 2)) : block("", "");
}

export function HoursEditor({ hours }: { hours: WeeklyHours }) {
  const [days, setDays] = useState(() =>
    DAYS.map((_, d) => ({ open: Boolean(hours[d]?.length), blocks: (hours[d]?.length ? hours[d] : [{ start: "09:00", end: "17:00" }]).map((b) => block(b.start, b.end)) })),
  );
  const change = (day: number, to: Partial<(typeof days)[number]>) => setDays((all) => all.map((d, i) => (i === day ? { ...d, ...to } : d)));

  return (
    <fieldset className="min-w-0">
      <legend className="font-semibold">Hours</legend>
      <p className="text-sm text-soft">Use + to add another time to a day, for example to leave a lunch break.</p>
      <div className="mt-2 divide-y divide-line border-y border-line">
        {DAYS.map((name, d) => {
          const { open, blocks } = days[d];
          const set = (id: number, to: Partial<Block>) => change(d, { blocks: blocks.map((b) => (b.id === id ? { ...b, ...to } : b)) });
          return (
            <div key={name} className="grid gap-x-4 py-2 sm:grid-cols-[9rem_minmax(0,1fr)]" role="group" aria-label={name}>
              <label className="flex min-h-11 cursor-pointer items-center gap-3 self-start">
                <input type="checkbox" name={`day${d}`} checked={open} onChange={(e) => change(d, { open: e.target.checked })} className="size-4 shrink-0 accent-accent" />
                {name}
              </label>
              {open ? (
                <div className="grid gap-2">
                  {blocks.map((b, i) => {
                    const which = blocks.length > 1 ? ` ${i + 1}` : "";
                    return (
                      <div key={b.id} className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                        <input className="field w-32 max-sm:px-2 sm:w-34" type="time" required name={`start${d}`} aria-label={`${name} start${which}`} value={b.start} onChange={(e) => set(b.id, { start: e.target.value })} />
                        to
                        <input className="field w-32 max-sm:px-2 sm:w-34" type="time" required name={`end${d}`} aria-label={`${name} end${which}`} value={b.end} onChange={(e) => set(b.id, { end: e.target.value })} />
                        {blocks.length > 1 && (
                          <button type="button" className={icon} title="Remove this time" aria-label={`Remove ${name} time${which}`} onClick={() => change(d, { blocks: blocks.filter((x) => x.id !== b.id) })}>
                            <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="m4 4 8 8m0-8-8 8" /></svg>
                          </button>
                        )}
                        {i === blocks.length - 1 && blocks.length < MAX && (
                          <button type="button" className={icon} title="Add another time" aria-label={`Add another time on ${name}`} onClick={() => change(d, { blocks: [...blocks, following(blocks)] })}>
                            <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M8 2.5v11M2.5 8h11" /></svg>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : <p className="flex min-h-11 items-center text-soft">Not available</p>}
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}
