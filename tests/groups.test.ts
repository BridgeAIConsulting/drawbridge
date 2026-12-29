import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { cancelBooking, createBooking, findHosts, findOffering, freeSlots, loadBooking, rescheduleBooking } from "@/lib/bookings";
import { encrypt } from "@/lib/crypto";
import type { Db } from "@/lib/db";
import { bookings, eventTypes, users, type EventType, type User } from "@/lib/db/schema";
import { computeSlots, DEFAULT_HOURS } from "@/lib/slots";
import type { FakeState } from "./fake-calendars.mjs";
import { addHost, addType, request, setup } from "./helpers";

const HALF = 1_800_000;
let db: Db, state: FakeState, ann: User, bo: User, type: EventType;

describe.each([["microsoft", "google"], ["google", "microsoft"], ["microsoft", "microsoft"]] as const)("a %s host with a %s teammate", (first, second) => {
  beforeEach(async () => {
    ({ db, state } = await setup());
    ann = await addHost(db, first, { email: "ann@example.com", name: "Ann", slug: "ann", subject: "a", accessToken: encrypt("ann-token") });
    bo = await addHost(db, second, { email: "bo@example.com", name: "Bo", slug: "bo", subject: "b", accessToken: encrypt("bo-token") });
    state.accounts = { "ann@example.com": "ann-token", "bo@example.com": "bo-token" };
    type = await addType(db);
  });
  const together = async (exclude?: Awaited<ReturnType<typeof createBooking>>) => (await freeSlots(ann, type, { others: [bo], exclude })).map(Number);
  const alone = async (who: User) => (await freeSlots(who, type)).map(Number);
  /** Forget that a booking is new, so only calendars and lasting records count. */
  const age = () => db.update(bookings).set({ updatedAt: new Date(Date.now() - 3_600_000) });

  it("offers only times when both are free", async () => {
    const all = await together();
    const [a, b] = [all[8], all[14]];
    state.addBusy(new Date(a), new Date(a + HALF), "busy", "ann-token");
    state.addBusy(new Date(b), new Date(b + HALF), "busy", "bo-token");
    // Page views share a calendar lookup for a few seconds, so ask as different people.
    [ann, bo] = await Promise.all([ann, bo].map(async (u) => ({ ...u })));
    await expect(createBooking(ann, type, request(new Date(a)), [bo])).rejects.toThrow("just taken");
    await expect(createBooking(ann, type, request(new Date(b)), [bo])).rejects.toThrow("just taken");
    await expect(createBooking(ann, type, request(new Date(b)))).resolves.toBeTruthy();
  });

  it("sends one invitation with the guest and teammate on it, and blocks both people", async () => {
    const start = new Date((await together())[10]);
    const booking = await createBooking(ann, type, request(start, { extraGuests: ["bo@example.com"] }), [bo]);
    const event = state.events.get(booking.externalId!)!;
    expect(event.attendees).toHaveLength(2);
    expect(event.body.subject ?? event.body.summary).toBe("Review: Ada Guest and Ann and Bo");
    await expect(createBooking(bo, type, request(start, { email: "x@guest.example" }))).rejects.toThrow("just taken");
    await expect(createBooking(ann, type, request(start, { email: "x@guest.example" }))).rejects.toThrow("just taken");
  });

  it("keeps the teammate booked even if the invitation never reaches their calendar", async () => {
    const start = new Date((await together())[10]);
    await createBooking(ann, type, request(start), [bo]);
    for (const e of [...state.events.values()]) if (e.copy) state.events.delete(e.id);
    await age();
    expect(await alone(bo)).not.toContain(Number(start));
  });

  it("can move to a time overlapping its own old one, despite the teammate's copy", async () => {
    [type] = await db.update(eventTypes).set({ duration: 60 }).where(eq(eventTypes.id, type.id)).returning();
    const start = new Date((await together())[2]);
    const booking = await createBooking(ann, type, request(start), [bo]);
    await age();
    const to = new Date(+start + HALF);
    expect(await together(booking)).toContain(+to);
    await rescheduleBooking(booking.id, to, "Ada");
    expect([...state.events.values()].filter((e) => e.uid === booking.icalUid).every((e) => +e.start === +to)).toBe(true);
  });

  it("checks the teammate's calendar when rescheduling, and frees both when cancelled", async () => {
    const all = await together();
    const booking = await createBooking(ann, type, request(new Date(all[10])), [bo]);
    state.addBusy(new Date(all[20]), new Date(all[20] + HALF), "busy", "bo-token");
    await expect(rescheduleBooking(booking.id, new Date(all[20]), "Ada")).rejects.toThrow("just taken");
    await cancelBooking(booking.id, "Ada", "");
    await expect(createBooking(bo, type, request(new Date(all[10])))).resolves.toBeTruthy();
  });

  it("gives overlapping groups asked for at once only one booking", async () => {
    const start = new Date((await together())[10]);
    const tries = await Promise.allSettled([
      createBooking(ann, type, request(start, { email: "1@guest.example" }), [bo]),
      createBooking(bo, type, request(start, { email: "2@guest.example" }), [ann]),
      createBooking(bo, type, request(start, { email: "3@guest.example" })),
    ]);
    expect(tries.filter((t) => t.status === "fulfilled")).toHaveLength(1);
  });

  it("can't be booked while one person's calendar is disconnected", async () => {
    const start = new Date((await together())[10]);
    await expect(createBooking(ann, type, request(start), [{ ...bo, connected: false }])).rejects.toThrow("Bo isn't taking bookings");
  });

  it("carries on without a teammate who has left", async () => {
    const all = await together();
    const booking = await createBooking(ann, type, request(new Date(all[10])), [bo]);
    await db.update(users).set({ status: "disabled", connected: false }).where(eq(users.id, bo.id));
    expect((await loadBooking(booking.id))!.coHosts).toEqual([]);
    await expect(rescheduleBooking(booking.id, new Date(all[20]), "Ada")).resolves.toBeTruthy();
  });

  it("reads group links in either form and refuses unknown people", async () => {
    const names = async (s: string) => (await findHosts(s))?.map((h) => h.name) ?? null;
    expect(await names("ann+bo")).toEqual(["Ann", "Bo"]);
    expect(await names("Bo%2Bann")).toEqual(["Bo", "Ann"]);
    expect(await names("ann+ann")).toEqual(["Ann"]);
    for (const bad of ["ann+nobody", "ann+", "+", "%E0%A4%A", "a+b+c+d+e+f+g"]) expect(await names(bad)).toBeNull();
  });

  it("only offers meeting types that everyone offers", async () => {
    await db.update(eventTypes).set({ hostIds: [ann.id] });
    expect(await findOffering("ann", "review")).toBeTruthy();
    expect(await findOffering("ann+bo", "review")).toBeNull();
  });
});

it("fits a group into everyone's hours across time zones", () => {
  const rules = { hours: DEFAULT_HOURS, timeZone: "America/New_York", duration: 60, interval: 30, bufferBefore: 0, bufferAfter: 0, minNoticeHours: 0, maxDaysAhead: 1 };
  const slots = computeSlots(rules, [], new Date("2026-01-05T05:00:00Z"), [{ hours: { 1: [{ start: "09:15", end: "17:00" }] }, timeZone: "Europe/London" }]);
  // New York opens at 14:00Z and London closes at 17:00Z.
  expect(slots.map((s) => s.toISOString().slice(11, 16))).toEqual(["14:00", "14:30", "15:00", "15:30", "16:00"]);
});
