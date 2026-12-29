import type { WeeklyHours } from "./db/schema";
import { UserError } from "./errors";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
export const MAX_BLOCKS = 6;

/** Reads the hours form, where each ticked day has one or more start and end times. */
export function readHours(form: FormData): WeeklyHours {
  const hours: WeeklyHours = {};
  DAYS.forEach((name, day) => {
    if (!form.get(`day${day}`)) return;
    const [starts, ends] = [form.getAll(`start${day}`), form.getAll(`end${day}`)].map((list) => list.map(String));
    if (!starts.length || starts.length !== ends.length || starts.length > MAX_BLOCKS) throw new UserError(`Please check your hours for ${name}.`);
    const blocks = starts.map((start, i) => ({ start, end: ends[i] })).sort((a, b) => a.start.localeCompare(b.start));
    const joined: typeof blocks = [];
    for (const block of blocks) {
      if (!TIME.test(block.start) || !TIME.test(block.end)) throw new UserError(`Please fill in every time for ${name}.`);
      if (block.start >= block.end) throw new UserError(`On ${name}, each end time has to be after its start time.`);
      const last = joined.at(-1);
      if (last && block.start < last.end) throw new UserError(`Two of your times on ${name} overlap.`);
      // 9 to 12 and 12 to 5 is really 9 to 5, so a meeting can run across noon.
      if (last && block.start === last.end) last.end = block.end;
      else joined.push(block);
    }
    hours[day] = joined;
  });
  return hours;
}
