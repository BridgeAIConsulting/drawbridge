import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { cancelBooking, createBooking, freeSlots, rescheduleBooking } from "@/lib/bookings";
import type { Db } from "@/lib/db";
import { bookingLog, bookings, reminders, users, type Booking, type EventType, type User } from "@/lib/db/schema";
import { dueReminder, sendReminders } from "@/lib/reminders";
import { saveTokens } from "@/lib/users";
import type { FakeState } from "./fake-calendars.mjs";
import { addHost, addType, request, setup } from "./helpers";

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;

describe("when a reminder is due", () => {
  const start = new Date("2026-03-10T15:00:00Z");
  const before = (ms: number) => new Date(start.getTime() - ms);
  const booked = before(20 * DAY);
  it.each([
    ["too early", [1440], booked, before(DAY + MIN), null],
    ["on time", [1440], booked, before(DAY), 1440],
    ["a little late", [1440], booked, before(DAY - 2 * HOUR), 1440],
    ["far too late", [1440], booked, before(DAY - 4 * HOUR), null],
    ["booked after it was due", [1440], before(DAY - MIN), before(DAY - 5 * MIN), null],
    ["booked late, but the second one still counts", [1440, 60], before(5 * HOUR), before(HOUR), 60],
    ["both passed", [120, 60], booked, before(50 * MIN), 60],
    ["already started", [60], booked, start, null],
    ["none chosen", [], booked, before(HOUR), null],
  ])("%s", (_, times, setAt, now, expected) => expect(dueReminder(times, start, setAt, now)).toBe(expected));
});

describe.each(["microsoft", "google"] as const)("reminders from a %s mailbox", (provider) => {
  let db: Db, state: FakeState, host: User, type: EventType, booking: Booking, slots: Date[];
  const early = () => db.update(bookings).set({ timeSetAt: new Date(Date.now() - 30 * DAY) });
  const at = (b: Booking, minutes = 1440) => new Date(b.startsAt.getTime() - minutes * MIN + MIN);

  beforeEach(async () => {
    ({ db, state } = await setup());
    host = await addHost(db, provider, { remindersEnabled: true });
    type = await addType(db, { reminders: [1440, 60] });
    slots = (await freeSlots(host, type)).filter((s) => s.getTime() > Date.now() + 5 * DAY);
    booking = await createBooking(host, type, request(slots[0], { extraGuests: ["bo@guest.example"], source: "linkedin" }));
    await early();
  });
  const log = async () => (await db.select().from(bookingLog)).map((l) => l.action);

  it("sends each one once, to every guest, in the guest's time zone", async () => {
    await sendReminders(new Date(booking.startsAt.getTime() - 2 * DAY));
    expect(state.mail).toHaveLength(0);
    await Promise.all([sendReminders(at(booking)), sendReminders(at(booking)), sendReminders(at(booking))]);
    await sendReminders(at(booking));
    expect(state.mail).toHaveLength(1);
    const [mail] = state.mail;
    expect(mail.to).toEqual(["ada@guest.example", "bo@guest.example"]);
    expect(mail.subject).toMatch(/^Reminder: Review with Morgan Lee, .* (GMT|GMT\+1|BST)$/);
    expect(mail.body.content).toContain("/m/");
    expect(mail.body.content).toContain("Join the video call");
    expect(mail.body.content).not.toContain("linkedin");
    await sendReminders(at(booking, 60));
    expect(state.mail).toHaveLength(2);
    expect(await log()).toEqual(["booked", "reminded", "reminded"]);
  });

  it("only sends for hosts who said yes and are connected", async () => {
    for (const values of [{ remindersEnabled: null }, { remindersEnabled: false }, { remindersEnabled: true, connected: false }]) {
      await db.update(users).set(values);
      await sendReminders(at(booking));
    }
    expect(state.mail).toHaveLength(0);
  });

  it("checks the calendar first: nothing for a deleted meeting, and the new time for a moved one", async () => {
    const event = state.events.get(booking.externalId!)!;
    Object.assign(event, { start: new Date(+event.start + DAY), end: new Date(+event.end + DAY) });
    await sendReminders(at(booking));
    expect(state.mail).toHaveLength(0);
    const [moved] = await db.select().from(bookings);
    expect(+moved.startsAt).toBe(+booking.startsAt + DAY);
    await early();
    await sendReminders(at(moved));
    expect(state.mail).toHaveLength(1);
    state.events.delete(booking.externalId!);
    await sendReminders(at(moved, 60));
    expect(state.mail).toHaveLength(1);
  });

  it("starts again when the guest reschedules, and stops when they cancel", async () => {
    await sendReminders(at(booking));
    const moved = await rescheduleBooking(booking.id, slots.find((s) => +s > +slots[0] + 2 * DAY)!, "Ada");
    await early();
    await sendReminders(at(moved));
    expect(state.mail).toHaveLength(2);
    await cancelBooking(booking.id, "Ada", "");
    await sendReminders(at(moved, 60));
    expect(state.mail).toHaveLength(2);
  });

  it("tries again if sending fails, then gives up and says so", async () => {
    state.intercept = (c) => (/sendMail|gmail/.test(c.path) ? new Response("{}", { status: 503 }) : undefined);
    await sendReminders(at(booking));
    state.intercept = null;
    await sendReminders(at(booking));
    expect(state.mail).toHaveLength(1);
    state.intercept = (c) => (/sendMail|gmail/.test(c.path) ? new Response("{}", { status: 403 }) : undefined);
    for (let i = 0; i < 5; i++) await sendReminders(at(booking, 60));
    expect(await log()).toEqual(["booked", "reminded", "reminder_failed"]);
    expect((await db.select().from(reminders).where(eq(reminders.minutes, 60)))[0]).toMatchObject({ status: "failed", attempts: 3 });
  });

  it("one host's trouble doesn't hold up another's reminders", async () => {
    const other = await addHost(db, provider, { email: "bo@example.com", slug: "bo", subject: "b", remindersEnabled: true, accessToken: "broken", refreshToken: "broken" });
    await db.insert(bookings).values({ ...booking, id: undefined, hostId: other.id, externalId: "x", startsAt: new Date(+booking.startsAt - MIN), timeSetAt: new Date(0) });
    await sendReminders(at(booking));
    expect(state.mail).toHaveLength(1);
  });

  it("asks for a fresh token after a sign-in that can't send email", async () => {
    const tokens = { accessToken: "a", refreshToken: null, expiresAt: new Date(Date.now() + HOUR), scopes: [] };
    expect(+(await saveTokens(host, tokens, false, null)).accessExpiresAt!).toBe(0);
    expect(await saveTokens(host, tokens, true, "bookings")).toMatchObject({ mailEnabled: true, accessExpiresAt: tokens.expiresAt });
    expect(await saveTokens({ ...host, remindersEnabled: null }, tokens, false, "reminders")).toMatchObject({ accessExpiresAt: tokens.expiresAt });
  });
});
