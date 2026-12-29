import { expect, it } from "vitest";
import { readHours } from "@/lib/hours";
import { computeSlots } from "@/lib/slots";

const form = (...blocks: [string, string][]) => {
  const f = new FormData();
  f.set("day3", "on");
  for (const [start, end] of blocks) { f.append("start3", start); f.append("end3", end); }
  return f;
};

it("keeps several blocks on one day, in order", () => {
  expect(readHours(form(["13:00", "17:00"], ["09:00", "12:00"]))).toEqual({ 3: [{ start: "09:00", end: "12:00" }, { start: "13:00", end: "17:00" }] });
});
it("joins blocks that touch, and refuses ones that overlap, run backwards or are blank", () => {
  expect(readHours(form(["09:00", "12:00"], ["12:00", "17:00"]))[3]).toEqual([{ start: "09:00", end: "17:00" }]);
  expect(() => readHours(form(["09:00", "12:00"], ["11:00", "17:00"]))).toThrow("on Wednesday overlap");
  expect(() => readHours(form(["12:00", "09:00"]))).toThrow("On Wednesday");
  expect(() => readHours(form(["09:00", ""]))).toThrow("fill in every time for Wednesday");
  expect(() => readHours(form())).toThrow("Wednesday");
});
it("skips days that aren't ticked", () => expect(readHours(new FormData())).toEqual({}));
it("never offers a meeting that runs into the gap", () => {
  const rules = { hours: readHours(form(["09:00", "12:00"], ["13:30", "15:00"])), timeZone: "UTC", duration: 60, interval: 60, bufferBefore: 0, bufferAfter: 0, minNoticeHours: 0, maxDaysAhead: 1 };
  expect(computeSlots(rules, [], new Date("2026-01-07T00:00:00Z")).map((d) => d.toISOString().slice(11, 16))).toEqual(["09:00", "10:00", "11:00", "13:30"]);
});
