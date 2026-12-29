import { addDays } from "date-fns";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import type { WeeklyHours } from "./db/schema";

export interface Interval {
  start: Date;
  end: Date;
}

export interface SlotRules {
  hours: WeeklyHours;
  timeZone: string;
  duration: number;
  interval: number;
  bufferBefore: number;
  bufferAfter: number;
  minNoticeHours: number;
  maxDaysAhead: number;
}

const MINUTE = 60_000;

export const DEFAULT_HOURS: WeeklyHours = Object.fromEntries(
  [1, 2, 3, 4, 5].map((day) => [day, [{ start: "09:00", end: "17:00" }]]),
);

export const overlaps = (a: Interval, b: Interval) => a.start < b.end && b.start < a.end;

/** The period a meeting takes up once its buffers are included. */
export const withBuffers = (start: Date, rules: Pick<SlotRules, "duration" | "bufferBefore" | "bufferAfter">): Interval => ({
  start: new Date(start.getTime() - rules.bufferBefore * MINUTE),
  end: new Date(start.getTime() + (rules.duration + rules.bufferAfter) * MINUTE),
});

export function bookingWindow(rules: Pick<SlotRules, "minNoticeHours" | "maxDaysAhead">, now: Date): Interval {
  return { start: new Date(now.getTime() + rules.minNoticeHours * 60 * MINUTE), end: addDays(now, rules.maxDaysAhead) };
}

/** Whether a meeting fits inside someone's hours on that day, wherever they are. */
function isOpen(person: Pick<SlotRules, "hours" | "timeZone">, start: Date, duration: number): boolean {
  const date = formatInTimeZone(start, person.timeZone, "yyyy-MM-dd");
  const ranges = person.hours[new Date(`${date}T12:00:00Z`).getUTCDay()] ?? [];
  const at = (time: string) => fromZonedTime(`${date}T${time}:00`, person.timeZone).getTime();
  return ranges.some((r) => at(r.start) <= start.getTime() && start.getTime() + duration * MINUTE <= at(r.end));
}

/** Every start time that's inside the host's hours, inside the booking window and clear of busy time. With others, it has to suit their hours too. */
export function computeSlots(rules: SlotRules, busy: Interval[], now: Date, others: Pick<SlotRules, "hours" | "timeZone">[] = []): Date[] {
  const window = bookingWindow(rules, now);
  const sorted = [...busy].sort((a, b) => a.start.getTime() - b.start.getTime());
  const slots: Date[] = [];
  // Step through calendar dates at noon UTC, so a clock change can't skip or repeat one.
  const first = formatInTimeZone(window.start, rules.timeZone, "yyyy-MM-dd");
  const last = formatInTimeZone(window.end, rules.timeZone, "yyyy-MM-dd");
  for (let day = new Date(`${first}T12:00:00Z`); ; day = new Date(day.getTime() + 24 * 60 * MINUTE)) {
    const date = day.toISOString().slice(0, 10);
    if (date > last) break;
    for (const range of rules.hours[day.getUTCDay()] ?? []) {
      const close = fromZonedTime(`${date}T${range.end}:00`, rules.timeZone).getTime();
      let start = fromZonedTime(`${date}T${range.start}:00`, rules.timeZone).getTime();
      for (; start + rules.duration * MINUTE <= close; start += rules.interval * MINUTE) {
        const slot = new Date(start);
        if (slot < window.start || slot > window.end) continue;
        const needed = withBuffers(slot, rules);
        if (!sorted.some((b) => overlaps(needed, b)) && others.every((o) => isOpen(o, slot, rules.duration))) slots.push(slot);
      }
    }
  }
  return slots;
}
