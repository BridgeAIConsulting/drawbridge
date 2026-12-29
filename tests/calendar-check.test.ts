import { eq } from "drizzle-orm";
import { beforeEach, expect, it, vi } from "vitest";
import { freeSlots } from "@/lib/bookings";
import { checkCalendar, recheckCalendars } from "@/lib/calendar";
import type { Db } from "@/lib/db";
import { providers } from "@/lib/db/schema";
import { providerProblem } from "@/lib/problems";
import { addHost, addType, setup } from "./helpers";

let db: Db, state: Awaited<ReturnType<typeof setup>>["state"];
const saved = async (id: "google" | "microsoft") => (await db.select().from(providers).where(eq(providers.id, id)))[0];
beforeEach(async () => {
  ({ db, state } = await setup());
  vi.spyOn(console, "error").mockImplementation(() => {});
});

it("tells admins to turn the Calendar API on, tells guests who to contact, and clears once it's fixed", async () => {
  const host = await addHost(db, "google");
  const type = await addType(db);
  state.calendarOff = true;
  expect(await checkCalendar(host)).toBeNull();
  const problem = providerProblem({ ...(await saved("google")), clientId: "123-abc.apps.googleusercontent.com" });
  expect(problem?.text).toContain("Google Calendar API is turned off");
  expect(problem?.link?.href).toContain("project=123");
  await expect(freeSlots(host, type)).rejects.toThrow("contact them directly");
  // Getting a new token doesn't prove the calendar works.
  await freeSlots({ ...host, accessExpiresAt: new Date(0) }, type).catch(() => {});
  expect((await saved("google")).lastError).toBe("calendar_off");
  state.calendarOff = false;
  const after = await recheckCalendars(await db.select().from(providers));
  expect(after.every((p) => !p.lastError)).toBe(true);
});

it("explains problems with one person's account without blaming the whole setup", async () => {
  const host = await addHost(db, "microsoft");
  state.intercept = (c) => (c.path.endsWith("/calendarView") ? Response.json({ error: { code: "MailboxNotEnabledForRESTAPI" } }, { status: 404 }) : undefined);
  expect(await checkCalendar(host)).toContain("no Exchange Online mailbox");
  state.intercept = (c) => (c.path.endsWith("/calendarView") ? Response.json({ error: { code: "ErrorAccessDenied" } }, { status: 403 }) : undefined);
  expect(await checkCalendar(host)).toContain("403 ErrorAccessDenied");
  expect((await saved("microsoft")).lastError).toBeNull();
});
