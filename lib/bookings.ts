import { and, eq, gt, inArray, lt, ne, or, sql } from "drizzle-orm";
import { withCalendar } from "./calendar";
import { getCompany } from "./company";
import { db } from "./db";
import { bookingLog, bookings, eventTypes, users, type Booking, type EventType, type Location, type User } from "./db/schema";
import { UserError } from "./errors";
import { escapeHtml, formatWhen, inviteHtml, inviteTitle, joinNames, locationText } from "./invite";
import { readAnswers } from "./questions";
import type { CalendarEvent, CreatedEvent } from "./providers";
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

const MAX_HOSTS = 6;

/** Reads "ann" or "ann+bo". The first person sends the invitation. Null if any name is wrong. */
export async function findHosts(segment: string): Promise<[User, ...User[]] | null> {
  let slugs: string[];
  try {
    slugs = [...new Set(decodeURIComponent(segment).toLowerCase().split("+"))];
  } catch {
    return null;
  }
  if (slugs.length > MAX_HOSTS) return null;
  const hosts = await Promise.all(slugs.map(findHost));
  return hosts.every((h) => h !== null) ? (hosts as [User, ...User[]]) : null;
}

export const hostPath = (hosts: { slug: string }[]) => `/${hosts.map((h) => h.slug).join("+")}`;

export async function findOffering(hostSlugs: string, typeSlug: string): Promise<{ hosts: [User, ...User[]]; type: EventType } | null> {
  const hosts = await findHosts(hostSlugs);
  const [type] = await db().select().from(eventTypes).where(eq(eventTypes.slug, typeSlug));
  return hosts && type && hosts.every((h) => offeredBy(type, h)) ? { hosts, type } : null;
}

/** Meeting types that all of these people offer. */
export async function typesFor(...hosts: User[]): Promise<EventType[]> {
  const all = await db().select().from(eventTypes).where(eq(eventTypes.active, true)).orderBy(eventTypes.duration, eventTypes.name);
  return all.filter((t) => hosts.every((h) => offeredBy(t, h)));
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
  const own = opts.exclude;
  // A teammate's copy of the meeting has a different id, but the same uid.
  return events.filter((e) => !own || (e.id !== own.externalId && !(e.uid && e.uid === own.icalUid))).filter(blocks(host));
}

export const isCoHost = (hostId: string) => sql`${bookings.coHostIds} @> ${JSON.stringify([hostId])}::jsonb`;

/** Bookings that block these people even if their calendars don't show them. */
const heldBookings = (hosts: User[], excludeId?: string) => {
  const recent = gt(bookings.updatedAt, new Date(Date.now() - RECENT_MS));
  return and(
    or(
      and(inArray(bookings.hostId, hosts.map((h) => h.id)), recent),
      // A teammate's copy is only an invitation, which they may not have answered or even received.
      and(or(...hosts.map((h) => isCoHost(h.id))), or(eq(bookings.status, "confirmed"), recent)),
    ),
    inArray(bookings.status, ["pending", "confirmed"]),
    gt(bookings.endsAt, new Date()),
    ...(excludeId ? [ne(bookings.id, excludeId)] : []),
  );
};

/** Times that suit the host and, for a group meeting, every teammate as well. */
export async function freeSlots(host: User, type: EventType, opts: { exclude?: Booking; others?: User[] } = {}): Promise<Date[]> {
  const others = opts.others ?? [];
  const hosts = [host, ...others];
  const rules = rulesFor(host, type);
  const now = new Date();
  const window = bookingWindow(rules, now);
  const range = {
    start: new Date(window.start.getTime() - rules.bufferBefore * MINUTE),
    end: new Date(window.end.getTime() + (rules.duration + rules.bufferAfter) * MINUTE),
  };
  const [calendar, held] = await Promise.all([
    Promise.all(hosts.map((h) => busyTimes(h, range, opts))),
    db().select({ start: bookings.startsAt, end: bookings.endsAt }).from(bookings).where(heldBookings(hosts, opts.exclude?.id)),
  ]);
  return computeSlots(rules, [...calendar.flat(), ...held], now, others);
}

/** Check the exact time against a fresh look at every calendar. */
async function assertFree([host, ...others]: User[], type: EventType, start: Date, exclude?: Booking) {
  const rules = rulesFor(host, type);
  if (!computeSlots(rules, [], new Date(), others).some((s) => s.getTime() === start.getTime())) {
    throw new UserError("That time isn't available. Please pick another.", 409);
  }
  const needed = withBuffers(start, rules);
  const busy = (await Promise.all([host, ...others].map((h) => busyTimes(h, needed, { fresh: true, exclude })))).flat();
  if (busy.some((b) => overlaps(needed, b))) throw new UserError(TAKEN, 409);
}

type Tx = Parameters<Parameters<ReturnType<typeof db>["transaction"]>[0]>[0];

/**
 * Hold a time while the calendar is updated. One claim runs at a time per person,
 * so two guests who press "Book" together can't both get the same slot.
 */
async function claim<T>(hosts: User[], type: EventType, start: Date, excludeId: string | undefined, write: (tx: Tx) => Promise<T>): Promise<T> {
  const needed = withBuffers(start, type);
  return db().transaction(async (tx) => {
    // Always lock in the same order, so two overlapping groups can't end up waiting on each other.
    for (const id of hosts.map((h) => h.id).sort()) await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${id}, 0))`);
    const [clash] = await tx
      .select({ id: bookings.id })
      .from(bookings)
      .where(and(heldBookings(hosts, excludeId), lt(bookings.startsAt, needed.end), gt(bookings.endsAt, needed.start)))
      .limit(1);
    if (clash) throw new UserError(TAKEN, 409);
    return write(tx);
  });
}

const log = (bookingId: string, action: string, actor: string, detail?: string) =>
  db().insert(bookingLog).values({ bookingId, action, actor, detail });

/** Tell each host by email, if they turned that on. Never lets a mail problem undo a booking. */
const notifyHosts = (hosts: User[], booking: Booking, headline: string) => Promise.all(hosts.map((h) => notifyHost(h, booking, headline)));

async function notifyHost(host: User, booking: Booking, headline: string) {
  if (!host.mailEnabled) return;
  const rows = [
    ["What", booking.typeName],
    ["When", formatWhen(booking.startsAt, host.timeZone)],
    ["Guest", `${booking.guestName} (${booking.guestEmail})`],
    ["Phone", booking.guestPhone],
    ...booking.answers.map((a) => [a.question, a.answer]),
    ["Notes", booking.notes],
    ["Source", booking.source],
  ].filter((r): r is [string, string] => Boolean(r[1]));
  const html = `<p>${escapeHtml(headline)}</p><p>${rows.map(([k, v]) => `<b>${escapeHtml(k)}:</b> ${escapeHtml(v)}`).join("<br>")}</p>`;
  try {
    await withCalendar(host, (p, token) => p.sendMail(token, { to: [host.email], subject: `${headline}: ${booking.guestName}`.replace(/\s+/g, " "), html, keepCopy: false }));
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
  /** Question id -> answer. */
  answers: Record<string, string>;
  source: string | null;
  extraGuests: string[];
  timeZone: string;
  location: Location;
}

export async function createBooking(host: User, type: EventType, request: BookingRequest, others: User[] = []): Promise<Booking> {
  const hosts = [host, ...others];
  const away = hosts.find((h) => !isBookable(h));
  if (away) throw new UserError(`${away.name} isn't taking bookings right now.`, 503);
  if (!(await locationsFor(host, type)).includes(request.location)) throw new UserError("Please choose how you'd like to meet.");
  if ((type.requirePhone || request.location === "phone") && !request.phone) throw new UserError("Please add a phone number.");
  const answers = readAnswers(type.questions, request.answers);
  const [{ upcoming }] = await db()
    .select({ upcoming: sql<number>`count(*)::int` })
    .from(bookings)
    .where(and(eq(bookings.guestEmail, request.email), eq(bookings.status, "confirmed"), gt(bookings.startsAt, new Date())));
  if (upcoming >= 10) throw new UserError("You already have several meetings booked. Please contact us to add another.", 429);

  await assertFree(hosts, type, request.start);
  const company = await getCompany();
  const booking = await claim(hosts, type, request.start, undefined, async (tx) => {
    const [row] = await tx
      .insert(bookings)
      .values({
        hostId: host.id,
        coHostIds: others.map((o) => o.id),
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
        answers,
        source: request.source,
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
    title: inviteTitle(type.titleTemplate, { meeting: type.name, guest: request.name, host: joinNames(hosts), company: company.name }),
    html: inviteHtml(booking, type, host, joinNames(hosts), company),
    start: booking.startsAt,
    end: booking.endsAt,
    timeZone: host.timeZone,
    attendees: [
      { email: request.email, name: request.name },
      ...others.map((o) => ({ email: o.email, name: o.name })),
      ...request.extraGuests.filter((email) => !hosts.some((h) => h.email === email)).map((email) => ({ email })),
    ],
    location: booking.locationText,
    createVideoLink: request.location === "online",
  };
  let created: CreatedEvent;
  try {
    created = await withCalendar(host, (p, token) => p.createEvent(token, event));
  } catch (e) {
    await db().update(bookings).set({ status: "failed", updatedAt: new Date() }).where(eq(bookings.id, booking.id));
    throw e;
  }
  const [confirmed] = await db()
    .update(bookings)
    .set({ status: "confirmed", externalId: created.id, icalUid: created.uid, joinUrl: created.joinUrl ?? booking.joinUrl, updatedAt: new Date() })
    .where(eq(bookings.id, booking.id))
    .returning();
  await log(booking.id, "booked", request.name);
  await notifyHosts(hosts, confirmed, "New booking");
  return confirmed;
}

export async function loadBooking(id: string): Promise<{ booking: Booking; host: User; coHosts: User[]; type: EventType | null } | null> {
  const [row] = await db()
    .select({ booking: bookings, host: users, type: eventTypes })
    .from(bookings)
    .innerJoin(users, eq(users.id, bookings.hostId))
    .leftJoin(eventTypes, eq(eventTypes.id, bookings.eventTypeId))
    .where(eq(bookings.id, id));
  if (!row) return null;
  // People who have left the company no longer count.
  const { coHostIds } = row.booking;
  const team = coHostIds.length
    ? await db().select().from(users).where(and(inArray(users.id, coHostIds), eq(users.status, "active")))
    : [];
  return { ...row, coHosts: team.sort((a, b) => coHostIds.indexOf(a.id) - coHostIds.indexOf(b.id)) };
}

/** The calendar is the source of truth: copy over anything the host changed there directly. */
async function applyCalendar(booking: Booking, event: CalendarEvent | null): Promise<Booking> {
  let change: Partial<Booking>;
  let action: string;
  if (!event || event.cancelled) {
    change = { status: "cancelled" };
    action = "cancelled";
  } else if (event.start.getTime() !== booking.startsAt.getTime() || event.end.getTime() !== booking.endsAt.getTime()) {
    change = { startsAt: event.start, endsAt: event.end, timeSetAt: new Date() };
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
  const { booking, host, coHosts, type } = await current(id);
  const hosts = [host, ...coHosts];
  if (!type) throw new UserError("This type of meeting is no longer offered, so it can't be rescheduled online.", 409);
  if (start.getTime() === booking.startsAt.getTime()) return booking;
  await assertFree(hosts, type, start, booking);
  const moved = await claim(hosts, type, start, booking.id, async (tx) => {
    const [row] = await tx
      .update(bookings)
      .set({ startsAt: start, endsAt: new Date(start.getTime() + type.duration * MINUTE), timeSetAt: new Date(), updatedAt: new Date() })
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
      .set({ startsAt: booking.startsAt, endsAt: booking.endsAt, timeSetAt: booking.timeSetAt, updatedAt: new Date() })
      .where(and(eq(bookings.id, id), eq(bookings.startsAt, moved.startsAt)));
    throw e;
  }
  await log(id, "rescheduled", actor, `From ${booking.startsAt.toISOString()}`);
  await notifyHosts(hosts, moved, "Meeting rescheduled");
  return moved;
}

export async function cancelBooking(id: string, actor: string, message: string): Promise<Booking> {
  const { booking, host, coHosts } = await current(id);
  // Calendar first: if that fails the meeting is still on, and we should say so.
  await withCalendar(host, (p, token) => p.cancelEvent(token, booking.externalId!, message));
  const [cancelled] = await db()
    .update(bookings)
    .set({ status: "cancelled", updatedAt: new Date() })
    .where(eq(bookings.id, id))
    .returning();
  await log(id, "cancelled", actor, message || undefined);
  await notifyHosts([host, ...coHosts], cancelled, "Meeting cancelled");
  return cancelled;
}

