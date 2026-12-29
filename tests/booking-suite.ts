import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { cancelBooking, createBooking, freeSlots, loadBooking, rescheduleBooking, syncHost } from "@/lib/bookings";
import type { Db } from "@/lib/db";
import { bookingLog, bookings, eventTypes, providers, users, type EventType, type ProviderId, type User } from "@/lib/db/schema";
import type { FakeState } from "./fake-calendars.mjs";
import { addHost, addType, request, setup } from "./helpers";

const HOUR = 3_600_000;
let db: Db, state: FakeState, host: User, type: EventType;
const reload = async () => (await db.select().from(users).where(eq(users.id, host.id)))[0];
const all = () => db.select().from(bookings);

export const bookingTests = (provider: ProviderId) => describe(`bookings with ${provider}`, () => {
  beforeEach(async () => {
    ({ db, state } = await setup());
    host = await addHost(db, provider);
    type = await addType(db);
  });
  const slot = async (n = 10) => (await freeSlots(host, type))[n];

  it("creates a calendar event with the guest invited and a video link", async () => {
    const start = await slot();
    const booking = await createBooking(host, type, request(start, { notes: "<script>alert(1)</script>", extraGuests: ["bo@guest.example"] }));
    expect(booking.status).toBe("confirmed");
    expect(booking.joinUrl).toContain("/join");
    const event = state.events.get(booking.externalId!)!;
    expect(event.start.toISOString()).toBe(start.toISOString());
    expect(event.end.getTime() - event.start.getTime()).toBe(HOUR / 2);
    expect(event.attendees).toHaveLength(2);
    const html = provider === "google" ? event.body.description : event.body.body.content;
    expect(html).toContain("https://meet.example.com/m/");
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("<script>");
  });

  it("stops offering a time once it's booked", async () => {
    const start = await slot();
    await createBooking(host, type, request(start));
    expect((await freeSlots(host, type)).map(Number)).not.toContain(Number(start));
    await expect(createBooking(host, type, request(start, { email: "b@guest.example" }))).rejects.toThrow("just taken");
  });

  it("gives the slot to only one of several guests booking at once", async () => {
    const start = await slot();
    const results = await Promise.allSettled([1, 2, 3, 4, 5].map((n) => createBooking(host, type, request(start, { email: `g${n}@guest.example` }))));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(state.events.size).toBe(1);
  });

  it("checks the live calendar when booking, not just when showing times", async () => {
    const start = await slot();
    state.addBusy(start, new Date(start.getTime() + HOUR));
    await expect(createBooking(host, type, request(start))).rejects.toThrow("just taken");
    expect(await all()).toHaveLength(0);
  });

  it("handles free and tentative events the way the host asked", async () => {
    const [a, b] = [await slot(10), await slot(14)];
    state.addBusy(a, new Date(a.getTime() + HOUR / 2), "free");
    state.addBusy(b, new Date(b.getTime() + HOUR / 2), "tentative");
    await expect(createBooking(host, type, request(a))).resolves.toBeTruthy();
    await expect(createBooking(host, type, request(b))).rejects.toThrow("just taken");
    await expect(createBooking({ ...host, blockTentative: false }, type, request(b))).resolves.toBeTruthy();
  });

  it("refuses times outside the host's hours", async () => {
    const start = await slot();
    await expect(createBooking(host, type, request(new Date(start.getTime() + 60_000)))).rejects.toThrow("isn't available");
  });

  it("asks for a phone number on phone meetings and puts it in the location", async () => {
    const start = await slot();
    await expect(createBooking(host, type, request(start, { location: "phone" }))).rejects.toThrow("phone number");
    const booking = await createBooking(host, type, request(start, { location: "phone", phone: "+1 555 010 9999" }));
    expect(booking.locationText).toContain("555 010 9999");
    expect(booking.joinUrl).toBeNull();
  });

  it("only offers the host's own link when they have one", async () => {
    const start = await slot();
    await expect(createBooking(host, type, request(start, { location: "link" }))).rejects.toThrow("how you'd like to meet");
    const booking = await createBooking({ ...host, personalLink: "https://zoom.example/morgan" }, type, request(start, { location: "link" }));
    expect(booking.joinUrl).toBe("https://zoom.example/morgan");
  });

  it("moves the same event when rescheduling", async () => {
    const booking = await createBooking(host, type, request(await slot(10)));
    const to = await slot(20);
    const moved = await rescheduleBooking(booking.id, to, "Ada Guest");
    expect(moved.startsAt).toEqual(to);
    expect(state.events.size).toBe(1);
    expect(state.events.get(booking.externalId!)!.start).toEqual(to);
  });

  it("can reschedule to a time that overlaps the meeting's own old time", async () => {
    type = (await db.update(eventTypes).set({ duration: 60, interval: 30 }).where(eq(eventTypes.id, type.id)).returning())[0];
    const start = await slot(2);
    const booking = await createBooking(host, type, request(start));
    const to = new Date(start.getTime() + HOUR / 2);
    expect((await freeSlots(host, type, { exclude: booking })).map(Number)).toContain(Number(to));
    expect((await rescheduleBooking(booking.id, to, "Ada")).startsAt).toEqual(to);
  });

  it("follows a meeting the host moved in their own calendar, and can still change it", async () => {
    const booking = await createBooking(host, type, request(await slot(10)));
    const event = state.events.get(booking.externalId!)!;
    event.start = new Date(event.start.getTime() + 26 * HOUR);
    event.end = new Date(event.end.getTime() + 26 * HOUR);
    await syncHost(host);
    expect((await loadBooking(booking.id))!.booking.startsAt).toEqual(event.start);
    await cancelBooking(booking.id, "Ada Guest", "");
    expect((await loadBooking(booking.id))!.booking.status).toBe("cancelled");
  });

  it("notices a meeting deleted from the calendar", async () => {
    const booking = await createBooking(host, type, request(await slot()));
    state.events.delete(booking.externalId!);
    await syncHost(host);
    expect((await loadBooking(booking.id))!.booking.status).toBe("cancelled");
  });

  it("cancels in the calendar and frees the time", async () => {
    const start = await slot();
    const booking = await createBooking(host, type, request(start));
    await cancelBooking(booking.id, "Ada Guest", "Sorry");
    const event = state.events.get(booking.externalId!);
    expect(!event || event.cancelled).toBe(true);
    await expect(cancelBooking(booking.id, "Ada Guest", "")).rejects.toThrow("already been cancelled");
    await expect(createBooking(host, type, request(start))).resolves.toBeTruthy();
    expect((await db.select().from(bookingLog).where(eq(bookingLog.bookingId, booking.id))).map((l) => l.action)).toEqual(["booked", "cancelled"]);
  });

  it("frees the time again if the calendar refuses the event", async () => {
    const start = await slot();
    state.intercept = (c) => (c.method === "POST" && c.path.endsWith("/events") ? new Response("{}", { status: 500 }) : undefined);
    await expect(createBooking(host, type, request(start))).rejects.toThrow();
    expect((await all())[0].status).toBe("failed");
    state.intercept = null;
    await expect(createBooking(host, type, request(start))).resolves.toBeTruthy();
  });

  it("keeps the old time if moving the event fails", async () => {
    const start = await slot(10);
    const booking = await createBooking(host, type, request(start));
    state.intercept = (c) => (c.method === "PATCH" ? new Response("{}", { status: 500 }) : undefined);
    await expect(rescheduleBooking(booking.id, await slot(20), "Ada")).rejects.toThrow();
    expect((await loadBooking(booking.id))!.booking.startsAt).toEqual(start);
  });

  it("says a meeting is still on if cancelling fails", async () => {
    const booking = await createBooking(host, type, request(await slot()));
    state.intercept = (c) => (c.method === "DELETE" || c.path.endsWith("/cancel") ? new Response("{}", { status: 500 }) : undefined);
    await expect(cancelBooking(booking.id, "Ada", "")).rejects.toThrow();
    expect((await loadBooking(booking.id))!.booking.status).toBe("confirmed");
  });

  it("closes the booking page when the host's access is revoked", async () => {
    const start = await slot();
    await db.update(users).set({ accessExpiresAt: new Date(0) }).where(eq(users.id, host.id));
    host = await reload();
    state.intercept = (c) => (c.path.endsWith("/token") ? Response.json({ error: "invalid_grant" }, { status: 400 }) : undefined);
    await expect(createBooking(host, type, request(start))).rejects.toThrow("isn't connected");
    expect((await reload()).connected).toBe(false);
  });

  it("blames the setup, not the host, when the client secret expires", async () => {
    await db.update(users).set({ accessExpiresAt: new Date(0) }).where(eq(users.id, host.id));
    host = await reload();
    state.intercept = (c) => (c.path.endsWith("/token") ? Response.json({ error: "invalid_client" }, { status: 401 }) : undefined);
    await expect(freeSlots(host, type)).rejects.toThrow();
    expect((await reload()).connected).toBe(true);
    expect((await db.select().from(providers).where(eq(providers.id, provider)))[0].lastError).toBe("invalid_client");
    state.intercept = null;
    await freeSlots(await reload(), type);
    expect((await db.select().from(providers).where(eq(providers.id, provider)))[0].lastError).toBeNull();
  });

  it("renews a rejected token once and carries on", async () => {
    let rejected = false;
    state.intercept = (c) => (!rejected && !c.path.endsWith("/token") ? ((rejected = true), new Response("{}", { status: 401 })) : undefined);
    expect((await freeSlots(host, type)).length).toBeGreaterThan(0);
  });

  it("doesn't email the host unless they asked, and survives mail failing", async () => {
    await createBooking(host, type, request(await slot(10)));
    expect(state.calls.some((c) => /sendMail|gmail/.test(c.path))).toBe(false);
    host = (await db.update(users).set({ mailEnabled: true }).where(eq(users.id, host.id)).returning())[0];
    state.intercept = (c) => (/sendMail|gmail/.test(c.path) ? new Response("{}", { status: 500 }) : undefined);
    expect((await createBooking(host, type, request(await slot(20)))).status).toBe("confirmed");
  });
});
