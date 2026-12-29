import { describe, expect, it } from "vitest";
import { computeSlots, DEFAULT_HOURS, type SlotRules } from "@/lib/slots";

const rules: SlotRules = { hours: DEFAULT_HOURS, timeZone: "America/New_York", duration: 60, interval: 60, bufferBefore: 0, bufferAfter: 0, minNoticeHours: 0, maxDaysAhead: 1 };
const iso = (slots: Date[]) => slots.map((s) => s.toISOString());
const busy = (start: string, end: string) => ({ start: new Date(start), end: new Date(end) });

describe("computeSlots", () => {
  it("offers every slot that fits inside the day, in the host's time zone", () => {
    const slots = iso(computeSlots(rules, [], new Date("2026-01-05T05:00:00Z"))); // Monday 00:00 in New York
    expect(slots[0]).toBe("2026-01-05T14:00:00.000Z");
    expect(slots.at(-1)).toBe("2026-01-05T21:00:00.000Z");
    expect(slots).toHaveLength(8);
  });
  it("leaves out busy time but allows meetings back to back", () => {
    const slots = iso(computeSlots(rules, [busy("2026-01-05T15:00:00Z", "2026-01-05T16:00:00Z")], new Date("2026-01-05T05:00:00Z")));
    expect(slots).toContain("2026-01-05T14:00:00.000Z");
    expect(slots).not.toContain("2026-01-05T15:00:00.000Z");
    expect(slots).toContain("2026-01-05T16:00:00.000Z");
  });
  it("keeps buffers clear on both sides", () => {
    const slots = iso(computeSlots({ ...rules, bufferBefore: 15, bufferAfter: 15 }, [busy("2026-01-05T16:00:00Z", "2026-01-05T17:00:00Z")], new Date("2026-01-05T05:00:00Z")));
    expect(slots).toContain("2026-01-05T14:00:00.000Z");
    expect(slots).not.toContain("2026-01-05T15:00:00.000Z");
    expect(slots).not.toContain("2026-01-05T17:00:00.000Z");
    expect(slots).toContain("2026-01-05T18:00:00.000Z");
  });
  it("respects minimum notice", () => {
    expect(iso(computeSlots({ ...rules, minNoticeHours: 4 }, [], new Date("2026-01-05T14:30:00Z")))[0]).toBe("2026-01-05T19:00:00.000Z");
  });
  it("keeps local opening time through a clock change", () => {
    // US clocks go forward on Sunday, March 8, 2026.
    const slots = iso(computeSlots({ ...rules, maxDaysAhead: 4 }, [], new Date("2026-03-06T05:00:00Z")));
    expect(slots[0]).toBe("2026-03-06T14:00:00.000Z");
    expect(slots).toContain("2026-03-09T13:00:00.000Z");
    expect(slots.some((s) => s.startsWith("2026-03-09T21"))).toBe(false);
  });
  it("uses the host's weekday in zones far from UTC", () => {
    const slots = computeSlots({ ...rules, timeZone: "Pacific/Auckland", maxDaysAhead: 7 }, [], new Date("2026-01-02T00:00:00Z"));
    const days = new Set(slots.map((s) => new Intl.DateTimeFormat("en-US", { timeZone: "Pacific/Auckland", weekday: "short" }).format(s)));
    expect([...days].sort()).toEqual(["Fri", "Mon", "Thu", "Tue", "Wed"]);
  });
  it("matches a slow, obvious check on random calendars", () => {
    let seed = 7;
    const rand = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const now = new Date("2026-06-01T04:00:00Z");
    for (let i = 0; i < 100; i++) {
      const events = Array.from({ length: rand(12) }, () => {
        const start = now.getTime() + rand(5 * 1440) * 60_000;
        return { start: new Date(start), end: new Date(start + (rand(180) + 1) * 60_000) };
      });
      const r = { ...rules, duration: 30, interval: 15, bufferBefore: rand(30), bufferAfter: rand(30), maxDaysAhead: 5 };
      const all = computeSlots(r, [], now);
      const expected = all.filter((s) => {
        for (let m = -r.bufferBefore; m < r.duration + r.bufferAfter; m++) {
          const minute = s.getTime() + m * 60_000;
          if (events.some((e) => e.start.getTime() <= minute && minute < e.end.getTime())) return false;
        }
        return true;
      });
      expect(iso(computeSlots(r, events, now))).toEqual(iso(expected));
    }
  });
});
