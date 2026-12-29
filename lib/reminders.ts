import { and, eq, gt, inArray, lt, sql } from "drizzle-orm";
import { db } from "./db";
import { bookingLog, bookings, eventTypes, reminders, users, type Booking, type User } from "./db/schema";
import { loadBooking, syncBooking } from "./bookings";
import { withCalendar } from "./calendar";
import { getCompany } from "./company";
import { formatWhen, joinNames, reminderHtml } from "./invite";

const MINUTE = 60_000;
/** Minutes before a meeting that admins can choose from. */
export const REMINDER_TIMES = [
  [60, "1 hour before"],
  [120, "2 hours before"],
  [1440, "1 day before"],
  [2880, "2 days before"],
  [10080, "1 week before"],
] as const;
const FURTHEST = 10080;
/** If the timer was down for longer than this, a reminder is skipped rather than sent at an odd time. */
const LATE = 3 * 60 * MINUTE;
const TRIES = 3;

/** Which reminder should go out now, if any. When two are due, only the later one is worth sending. */
export function dueReminder(times: number[], startsAt: Date, timeSetAt: Date, now: Date): number | null {
  const passed = times.filter((m) => startsAt.getTime() - m * MINUTE <= now.getTime());
  if (!passed.length || startsAt <= now) return null;
  const minutes = Math.min(...passed);
  const due = startsAt.getTime() - minutes * MINUTE;
  // Someone who booked or moved the meeting after this doesn't need reminding of what they just did.
  return timeSetAt.getTime() < due && now.getTime() - due <= LATE ? minutes : null;
}

/** Send every reminder that's due. Safe to run at any time, as often as you like, on several servers at once. */
export async function sendReminders(now = new Date()): Promise<void> {
  const rows = await db()
    .select({ booking: bookings, times: eventTypes.reminders, host: users })
    .from(bookings)
    .innerJoin(users, eq(users.id, bookings.hostId))
    .innerJoin(eventTypes, eq(eventTypes.id, bookings.eventTypeId))
    .where(and(
      eq(bookings.status, "confirmed"),
      gt(bookings.startsAt, now),
      lt(bookings.startsAt, new Date(now.getTime() + FURTHEST * MINUTE + MINUTE)),
      eq(users.connected, true),
      eq(users.remindersEnabled, true),
    ))
    .orderBy(bookings.startsAt);
  const due = rows.flatMap(({ booking, times, host }) => {
    const minutes = dueReminder(times, booking.startsAt, booking.timeSetAt, now);
    return minutes ? [{ booking, host, minutes }] : [];
  });
  if (!due.length) return;
  const handled = await db().select().from(reminders).where(inArray(reminders.bookingId, due.map((d) => d.booking.id)));
  const isHandled = (b: Booking, minutes: number) =>
    handled.some((r) => r.bookingId === b.id && r.minutes === minutes && r.startsAt.getTime() === b.startsAt.getTime() && (r.status !== "failed" || r.attempts >= TRIES));

  // One host at a time per mailbox, a few hosts at once.
  const queues = new Map<string, { host: User; items: typeof due }>();
  for (const item of due) {
    if (isHandled(item.booking, item.minutes)) continue;
    const queue = queues.get(item.host.id) ?? { host: item.host, items: [] };
    queue.items.push(item);
    queues.set(item.host.id, queue);
  }
  const waiting = [...queues.values()];
  const stopAt = Date.now() + 4 * MINUTE; // The next run picks up anything left.
  const worker = async () => {
    for (let queue = waiting.shift(); queue; queue = waiting.shift()) {
      for (const { booking, minutes } of queue.items) {
        if (Date.now() > stopAt) return;
        await remind(booking, queue.host, minutes);
      }
    }
  };
  await Promise.all(Array.from({ length: 5 }, worker));
}

async function remind(booking: Booking, host: User, minutes: number): Promise<void> {
  const key = { bookingId: booking.id, startsAt: booking.startsAt, minutes };
  const mine = and(eq(reminders.bookingId, key.bookingId), eq(reminders.startsAt, key.startsAt), eq(reminders.minutes, minutes));
  // Claim it before sending, so two runs at once can't both send it. If a run dies halfway it isn't sent twice.
  const [claimed] = await db()
    .insert(reminders)
    .values(key)
    .onConflictDoUpdate({
      target: [reminders.bookingId, reminders.startsAt, reminders.minutes],
      set: { status: "sending", attempts: sql`${reminders.attempts} + 1` },
      setWhere: and(eq(reminders.status, "failed"), lt(reminders.attempts, TRIES)),
    })
    .returning();
  if (!claimed) return;
  try {
    // The host may have moved or cancelled it in their calendar since.
    await syncBooking(booking, host);
    const latest = await loadBooking(booking.id);
    if (latest?.booking.status !== "confirmed" || latest.booking.startsAt.getTime() !== booking.startsAt.getTime()) {
      await db().delete(reminders).where(mine);
      return;
    }
    const { booking: b, coHosts } = latest;
    const hosts = [host, ...coHosts];
    const company = await getCompany();
    await withCalendar(host, (p, token) =>
      p.sendMail(token, {
        to: [...new Set([b.guestEmail, ...b.extraGuests])].filter((e) => !hosts.some((h) => h.email === e)),
        subject: `Reminder: ${b.typeName} with ${joinNames(hosts)}, ${formatWhen(b.startsAt, b.guestTimeZone)}`,
        html: reminderHtml(b, joinNames(hosts), company),
        keepCopy: true,
      }),
    );
    await db().update(reminders).set({ status: "sent" }).where(mine);
    await db().insert(bookingLog).values({ bookingId: b.id, action: "reminded", actor: "Drawbridge" });
  } catch (e) {
    console.error("Could not send a reminder", e);
    await db().update(reminders).set({ status: "failed" }).where(and(mine, eq(reminders.status, "sending")));
    if (claimed.attempts >= TRIES) await db().insert(bookingLog).values({ bookingId: booking.id, action: "reminder_failed", actor: "Drawbridge" });
  }
}
