import { and, eq, gt, inArray, lt, ne, or, sql } from "drizzle-orm";
import { withCalendar } from "./calendar";
import { getCompany } from "./company";
import { db } from "./db";
import { bookingLog, bookings, eventTypes, users, type Booking, type EventType, type Location, type User } from "./db/schema";
import { UserError } from "./errors";
import { escapeHtml, formatWhen, inviteHtml, inviteTitle, locationText } from "./invite";
import type { CalendarEvent } from "./providers";
import { bookingWindow, computeSlots, overlaps, withBuffers, type Interval, type SlotRules } from "./slots";

const MINUTE = 60_000;
const TAKEN = "That time was just taken. Please pick another.";
/** How long our own record of a booking backs up the calendar, which can take a moment to show it. */
const RECENT_MS = 5 * MINUTE;

export const isBookable = (host: User) => host.status === "active" && host.connected;
export const offeredBy = (type: EventType, host: User) => type.active && (!type.hostIds || type.hostIds.includes(host.id));

export async function findHost(slug: string): Promise<User | null> {
  const [host] = await db().select().from(users).where(and(eq(users.slug, slug.toLowerCase()), eq(users.status, "active")));
  return host ?? null;
}

export async function findOffering(hostSlug: string, typeSlug: string): Promise<{ host: User; type: EventType } | null> {
  const host = await findHost(hostSlug);
  const [type] = await db().select().from(eventTypes).where(eq(eventTypes.slug, typeSlug));
  return host && type && offeredBy(type, host) ? { host, type } : null;
}

export async function typesFor(host: User): Promise<EventType[]> {
  const all = await db().select().from(eventTypes).where(eq(eventTypes.active, true)).orderBy(eventTypes.duration, eventTypes.name);
  return all.filter((t) => offeredBy(t, host));
}

/** The ways this host can actually meet, out of those the meeting type allows. */
export async function locationsFor(host: User, type: EventType): Promise<Location[]> {
  const company = await getCompany();
  return type.locations.filter((l) => {
    if (l === "link") return Boolean(host.personalLink);
    if (l === "in_person") return Boolean(host.address || company.address);
    return true;
  });
}

const rulesFor = (host: User, type: EventType): SlotRules => ({ ...type, hours: host.hours, timeZone: host.timeZone });

const blocks = (host: User) => (e: CalendarEvent) =>
  !e.cancelled && (e.show === "busy" || (e.show === "tentative" && host.blockTentative));

// Page views share a calendar lookup for a few seconds. Bookings always look again.
const cache = new Map<string, { expires: number; events: Promise<CalendarEvent[]> }>();

async function busyTimes(host: User, range: Interval, opts: { fresh?: boolean; exclude?: Booking } = {}): Promise<Interval[]> {
  const load = () => withCalendar(host, (p, token) => p.listEvents(token, range.start, range.end, host.timeZone));
  // Rounded to the minute so repeat visits can share a lookup.
  const key = [host.id, Math.floor(range.start.getTime() / MINUTE), Math.floor(range.end.getTime() / MINUTE)].join();
  let events: CalendarEvent[];
  const hit = cache.get(key);
  if (!opts.fresh && hit && hit.expires > Date.now()) events = await hit.events;
  else if (opts.fresh) events = await load();
  else {
    for (const [k, v] of cache) if (v.expires <= Date.now()) cache.delete(k);
    const pending = load();
    cache.set(key, { expires: Date.now() + 15_000, events: pending });
    pending.catch(() => cache.delete(key));
    events = await pending;
  }
  return events.filter((e) => e.id !== opts.exclude?.externalId).filter(blocks(host));
}

const recentBookings = (hostId: string, excludeId?: string) =>
  and(
    eq(bookings.hostId, hostId),
    inArray(bookings.status, ["pending", "confirmed"]),
    gt(bookings.updatedAt, new Date(Date.now() - RECENT_MS)),
    ...(excludeId ? [ne(bookings.id, excludeId)] : []),
  );

export async function freeSlots(host: User, type: EventType, opts: { exclude?: Booking } = {}): Promise<Date[]> {
  const rules = rulesFor(host, type);
  const now = new Date();
  const window = bookingWindow(rules, now);
  const range = {
    start: new Date(window.start.getTime() - rules.bufferBefore * MINUTE),
    end: new Date(window.end.getTime() + (rules.duration + rules.bufferAfter) * MINUTE),
  };
  const [calendar, recent] = await Promise.all([
    busyTimes(host, range, opts),
    db().select({ start: bookings.startsAt, end: bookings.endsAt }).from(bookings).where(recentBookings(host.id, opts.exclude?.id)),
  ]);
  return computeSlots(rules, [...calendar, ...recent], now);
}

/** Check the exact time against a fresh look at the calendar. */
async function assertFree(host: User, type: EventType, start: Date, exclude?: Booking) {
  const rules = rulesFor(host, type);
  if (!computeSlots(rules, [], new Date()).some((s) => s.getTime() === start.getTime())) {
    throw new UserError("That time isn't available. Please pick another.", 409);
  }
  const needed = withBuffers(start, rules);
  const busy = await busyTimes(host, needed, { fresh: true, exclude });
  if (busy.some((b) => overlaps(needed, b))) throw new UserError(TAKEN, 409);
}

type Tx = Parameters<Parameters<ReturnType<typeof db>["transaction"]>[0]>[0];

/**
 * Hold a time while the calendar is updated. One claim runs at a time per host,
 * so two guests who press "Book" together can't both get the same slot.
 */
async function claim<T>(host: User, type: EventType, start: Date, excludeId: string | undefined, write: (tx: Tx) => Promise<T>): Promise<T> {
  const needed = withBuffers(start, type);
  return db().transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${host.id}, 0))`);
    const [clash] = await tx
      .select({ id: bookings.id })
      .from(bookings)
      .where(and(recentBookings(host.id, excludeId), lt(bookings.startsAt, needed.end), gt(bookings.endsAt, needed.start)))
      .limit(1);
    if (clash) throw new UserError(TAKEN, 409);
    return write(tx);
  });
}

const log = (bookingId: string, action: string, actor: string, detail?: string) =>
  db().insert(bookingLog).values({ bookingId, action, actor, detail });

/** Tell the host by email, if they turned that on. Never lets a mail problem undo a booking. */
async function notifyHost(host: User, booking: Booking, headline: string) {
  if (!host.mailEnabled) return;
  const rows = [
    ["What", booking.typeName],
    ["When", formatWhen(booking.startsAt, host.timeZone)],
    ["Guest", `${booking.guestName} (${booking.guestEmail})`],
    ["Phone", booking.guestPhone],
    ["Notes", booking.notes],
  ].filter((r): r is [string, string] => Boolean(r[1]));
  const html = `<p>${escapeHtml(headline)}</p><p>${rows.map(([k, v]) => `<b>${k}:</b> ${escapeHtml(v)}`).join("<br>")}</p>`;
  try {
    await withCalendar(host, (p, token) => p.sendMail(token, host.email, `${headline}: ${booking.guestName}`.replace(/\s+/g, " "), html));
  } catch (e) {
    console.error("Could not email the host", e);
  }
}

export interface BookingRequest {
  start: Date;
  name: string;
  email: string;
  phone: string | null;
  notes: string | null;
  extraGuests: string[];
  timeZone: string;
  location: Location;
}

export async function createBooking(host: User, type: EventType, request: BookingRequest): Promise<Booking> {
  if (!isBookable(host)) throw new UserError(`${host.name} isn't taking bookings right now.`, 503);
  if (!(await locationsFor(host, type)).includes(request.location)) throw new UserError("Please choose how you'd like to meet.");
  if ((type.requirePhone || request.location === "phone") && !request.phone) throw new UserError("Please add a phone number.");
  const [{ upcoming }] = await db()
    .select({ upcoming: sql<number>`count(*)::int` })
    .from(bookings)
    .where(and(eq(bookings.guestEmail, request.email), eq(bookings.status, "confirmed"), gt(bookings.startsAt, new Date())));
  if (upcoming >= 10) throw new UserError("You already have several meetings booked. Please contact us to add another.", 429);

  await assertFree(host, type, request.start);
  const company = await getCompany();
  const booking = await claim(host, type, request.start, undefined, async (tx) => {
    const [row] = await tx
      .insert(bookings)
      .values({
        hostId: host.id,
        eventTypeId: type.id,
        typeName: type.name,
        startsAt: request.start,
        endsAt: new Date(request.start.getTime() + type.duration * MINUTE),
        guestName: request.name,
        guestEmail: request.email,
        guestPhone: request.phone,
        guestTimeZone: request.timeZone,
        extraGuests: request.extraGuests,
        notes: request.notes,
        location: request.location,
        locationText: locationText(request.location, host, company, request.phone),
        joinUrl: request.location === "link" ? host.personalLink : null,
        provider: host.provider!,
      })
      .returning();
    return row;
  });

  const event = {
    key: booking.id,
    title: inviteTitle(type.titleTemplate, { meeting: type.name, guest: request.name, host: host.name, company: company.name }),
    html: inviteHtml(booking, type, host, company),
    start: booking.startsAt,
    end: booking.endsAt,
    timeZone: host.timeZone,
    attendees: [{ email: request.email, name: request.name }, ...request.extraGuests.map((email) => ({ email }))],
    location: booking.locationText,
    createVideoLink: request.location === "online",
  };
  let created: { id: string; joinUrl: string | null };
  try {
    created = await withCalendar(host, (p, token) => p.createEvent(token, event));
  } catch (e) {
    await db().update(bookings).set({ status: "failed", updatedAt: new Date() }).where(eq(bookings.id, booking.id));
    throw e;
  }
  const [confirmed] = await db()
    .update(bookings)
    .set({ status: "confirmed", externalId: created.id, joinUrl: created.joinUrl ?? booking.joinUrl, updatedAt: new Date() })
    .where(eq(bookings.id, booking.id))
    .returning();
  await log(booking.id, "booked", request.name);
  await notifyHost(host, confirmed, "New booking");
  return confirmed;
}

export async function loadBooking(id: string): Promise<{ booking: Booking; host: User; type: EventType | null } | null> {
  const [row] = await db()
    .select({ booking: bookings, host: users, type: eventTypes })
    .from(bookings)
    .innerJoin(users, eq(users.id, bookings.hostId))
    .leftJoin(eventTypes, eq(eventTypes.id, bookings.eventTypeId))
    .where(eq(bookings.id, id));
  return row ?? null;
}

/** The calendar is the source of truth: copy over anything the host changed there directly. */
async function applyCalendar(booking: Booking, event: CalendarEvent | null): Promise<Booking> {
  let change: Partial<Booking>;
  let action: string;
  if (!event || event.cancelled) {
    change = { status: "cancelled" };
    action = "cancelled";
  } else if (event.start.getTime() !== booking.startsAt.getTime() || event.end.getTime() !== booking.endsAt.getTime()) {
    change = { startsAt: event.start, endsAt: event.end };
    action = "moved";
  } else if (event.joinUrl && !booking.joinUrl) {
    // Video links are sometimes ready a moment after the event is.
    const [updated] = await db().update(bookings).set({ joinUrl: event.joinUrl }).where(eq(bookings.id, booking.id)).returning();
    return updated;
  } else return booking;
  // Skip this if someone changed the booking here while we were reading the calendar.
  const [updated] = await db()
    .update(bookings)
    .set({ ...change, updatedAt: new Date() })
    .where(and(eq(bookings.id, booking.id), eq(bookings.status, "confirmed"), eq(bookings.startsAt, booking.startsAt)))
    .returning();
  if (!updated) return (await loadBooking(booking.id))!.booking;
  await log(booking.id, action, "Calendar", action === "moved" ? `From ${booking.startsAt.toISOString()}` : undefined);
  return updated;
}

const canReach = (booking: Booking, host: User) => host.connected && host.provider === booking.provider && Boolean(booking.externalId);

export async function syncBooking(booking: Booking, host: User): Promise<Booking> {
  if (booking.status !== "confirmed" || booking.endsAt < new Date() || !canReach(booking, host)) return booking;
  return applyCalendar(booking, await withCalendar(host, (p, token) => p.getEvent(token, booking.externalId!, host.timeZone)));
}

/** Bring a host's upcoming meetings in line with their calendar, at most once a minute. */
export async function syncHost(host: User): Promise<void> {
  const cutoff = new Date(Date.now() - MINUTE);
  const [due] = await db()
    .update(users)
    .set({ lastSyncedAt: new Date() })
    .where(and(eq(users.id, host.id), eq(users.connected, true), or(sql`${users.lastSyncedAt} is null`, lt(users.lastSyncedAt, cutoff))))
    .returning({ id: users.id });
  if (!due) return;
  const upcoming = (
    await db()
      .select()
      .from(bookings)
      .where(and(eq(bookings.hostId, host.id), eq(bookings.status, "confirmed"), gt(bookings.endsAt, new Date())))
  ).filter((b) => canReach(b, host));
  if (!upcoming.length) return;
  const end = new Date(Math.max(...upcoming.map((b) => b.endsAt.getTime())));
  const events = new Map(
    (await withCalendar(host, (p, token) => p.listEvents(token, new Date(), end, host.timeZone))).map((e) => [e.id, e]),
  );
  for (const booking of upcoming) {
    const event = events.get(booking.externalId!);
    // Not in the range any more: it was either deleted or moved somewhere else.
    if (event) await applyCalendar(booking, event);
    else await syncBooking(booking, host);
  }
}

async function current(id: string) {
  const loaded = await loadBooking(id);
  if (!loaded) throw new UserError("We couldn't find that meeting.", 404);
  if (loaded.booking.status !== "confirmed") throw new UserError("This meeting has already been cancelled.", 409);
  if (!canReach(loaded.booking, loaded.host)) {
    throw new UserError(`${loaded.host.name}'s calendar isn't connected, so this can't be changed online. Please contact them directly.`, 503);
  }
  const booking = await syncBooking(loaded.booking, loaded.host);
  if (booking.status !== "confirmed") throw new UserError("This meeting has already been cancelled.", 409);
  if (booking.startsAt < new Date()) throw new UserError("This meeting has already started.", 409);
  return { ...loaded, booking };
}

export async function rescheduleBooking(id: string, start: Date, actor: string): Promise<Booking> {
  const { booking, host, type } = await current(id);
  if (!type) throw new UserError("This type of meeting is no longer offered, so it can't be rescheduled online.", 409);
  if (start.getTime() === booking.startsAt.getTime()) return booking;
  await assertFree(host, type, start, booking);
  const moved = await claim(host, type, start, booking.id, async (tx) => {
    const [row] = await tx
      .update(bookings)
      .set({ startsAt: start, endsAt: new Date(start.getTime() + type.duration * MINUTE), updatedAt: new Date() })
      .where(and(eq(bookings.id, id), eq(bookings.status, "confirmed"), eq(bookings.startsAt, booking.startsAt)))
      .returning();
    if (!row) throw new UserError("This meeting was just changed. Please reload the page.", 409);
    return row;
  });
  try {
    await withCalendar(host, (p, token) => p.moveEvent(token, booking.externalId!, moved.startsAt, moved.endsAt, host.timeZone));
  } catch (e) {
    await db()
      .update(bookings)
      .set({ startsAt: booking.startsAt, endsAt: booking.endsAt, updatedAt: new Date() })
      .where(and(eq(bookings.id, id), eq(bookings.startsAt, moved.startsAt)));
    throw e;
  }
  await log(id, "rescheduled", actor, `From ${booking.startsAt.toISOString()}`);
  await notifyHost(host, moved, "Meeting rescheduled");
  return moved;
}

export async function cancelBooking(id: string, actor: string, message: string): Promise<Booking> {
  const { booking, host } = await current(id);
  // Calendar first: if that fails the meeting is still on, and we should say so.
  await withCalendar(host, (p, token) => p.cancelEvent(token, booking.externalId!, message));
  const [cancelled] = await db()
    .update(bookings)
    .set({ status: "cancelled", updatedAt: new Date() })
    .where(eq(bookings.id, id))
    .returning();
  await log(id, "cancelled", actor, message || undefined);
  await notifyHost(host, cancelled, "Meeting cancelled");
  return cancelled;
}

