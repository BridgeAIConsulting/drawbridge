import { afterEach, describe, expect, it, vi } from "vitest";
import "./helpers";
import { google } from "@/lib/providers/google";
import { microsoft } from "@/lib/providers/microsoft";

afterEach(() => vi.unstubAllGlobals());
const NY = "America/New_York";
const range = [new Date("2026-01-01Z"), new Date("2026-02-01Z")] as const;
const graph = (e: object) => ({ id: "1", isAllDay: false, isCancelled: false, showAs: "busy", start: { dateTime: "2026-01-05T15:00:00.0000000", timeZone: "UTC" }, end: { dateTime: "2026-01-05T16:00:00.0000000", timeZone: "UTC" }, ...e });

describe("reading calendars", () => {
  it("treats Microsoft all-day events as days where the host is", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ value: [graph({ isAllDay: true, start: { dateTime: "2026-01-05T00:00:00.0000000" }, end: { dateTime: "2026-01-06T00:00:00.0000000" } })] }));
    const [e] = await microsoft.listEvents("t", ...range, NY);
    expect([e.start.toISOString(), e.end.toISOString()]).toEqual(["2026-01-05T05:00:00.000Z", "2026-01-06T05:00:00.000Z"]);
  });
  it("treats Google all-day events as days where the host is", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ items: [{ id: "1", status: "confirmed", start: { date: "2026-01-05" }, end: { date: "2026-01-06" } }] }));
    expect((await google.listEvents("t", ...range, NY))[0].start.toISOString()).toBe("2026-01-05T05:00:00.000Z");
  });
  it("follows every page, but only on Microsoft's own site", async () => {
    let next = "https://graph.microsoft.com/v1.0/me/calendarView?page=2";
    vi.stubGlobal("fetch", async (url: string) => Response.json(url.includes("page=2") ? { value: [graph({ id: "2" })] } : { value: [graph({})], "@odata.nextLink": next }));
    expect(await microsoft.listEvents("t", ...range, NY)).toHaveLength(2);
    next = "https://evil.example/";
    await expect(microsoft.listEvents("t", ...range, NY)).rejects.toThrow("Unexpected");
  });
  it("ignores meetings the host declined and flags ones they haven't answered", async () => {
    const reply = (responseStatus: string) => ({ id: responseStatus, status: "confirmed", start: { dateTime: "2026-01-05T15:00:00Z" }, end: { dateTime: "2026-01-05T16:00:00Z" }, attendees: [{ self: true, responseStatus }] });
    vi.stubGlobal("fetch", async () => Response.json({ items: ["declined", "needsAction", "accepted"].map(reply) }));
    expect((await google.listEvents("t", ...range, NY)).map((e) => e.show)).toEqual(["free", "tentative", "busy"]);
    vi.stubGlobal("fetch", async () => Response.json({ value: [graph({ showAs: "oof" }), graph({ showAs: "workingElsewhere" }), graph({ showAs: "tentative" })] }));
    expect((await microsoft.listEvents("t", ...range, NY)).map((e) => e.show)).toEqual(["busy", "free", "tentative"]);
  });
  it("falls back to UTC for a time the host's clock repeats", async () => {
    let sent: any;
    vi.stubGlobal("fetch", async (_: string, init: RequestInit) => ((sent = JSON.parse(String(init.body))), Response.json({})));
    // 06:30Z on Nov 1, 2026 is the second 1:30 AM in New York.
    await microsoft.moveEvent("t", "1", new Date("2026-11-01T06:30:00Z"), new Date("2026-11-02T15:00:00Z"), NY);
    expect([sent.start.timeZone, sent.end.timeZone]).toEqual(["UTC", "Eastern Standard Time"]);
  });
});
