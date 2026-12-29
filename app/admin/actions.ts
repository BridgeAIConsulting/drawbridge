"use server";

import { and, eq, inArray, ne } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { act, text } from "@/lib/action";
import { cancelBooking, loadBooking } from "@/lib/bookings";
import { db } from "@/lib/db";
import { bookingLog, bookings, company, eventTypes, sessions, users, type Role, type User, type WeeklyHours } from "@/lib/db/schema";
import { UserError } from "@/lib/errors";
import { atLeast, endSession, requireUser } from "@/lib/session";
import { questionList } from "@/lib/questions";
import { REMINDER_TIMES } from "@/lib/reminders";
import { assertSlug, inviteUser, removeUser, setRole, slugify } from "@/lib/users";
import { email, optional, parse, timeZone, webUrl } from "@/lib/validate";

const uuid = (value: string) => parse(z.uuid("That item no longer exists."), value);

export async function signOut() {
  await endSession();
  redirect("/login");
}

/** Members can only touch their own meetings. Managers and admins can touch anyone's. */
async function bookingFor(user: User, id: string) {
  const loaded = await loadBooking(uuid(id));
  if (!loaded || (![loaded.host, ...loaded.coHosts].some((h) => h.id === user.id) && !atLeast(user, "manager"))) throw new UserError("We couldn't find that meeting.", 404);
  return loaded.booking;
}

export const cancelMeeting = async (id: string, form: FormData) =>
  act("Cancelled", async () => {
    const user = await requireUser();
    const booking = await bookingFor(user, id);
    await cancelBooking(booking.id, user.name, text(form, "message").slice(0, 500));
  });

export const setOutcome = async (id: string, outcome: "completed" | "no_show" | null) =>
  act("Saved", async () => {
    const user = await requireUser();
    const booking = await bookingFor(user, id);
    const value = parse(z.enum(["completed", "no_show"]).nullable(), outcome);
    if (booking.status !== "confirmed" || booking.startsAt > new Date()) throw new UserError("This meeting hasn't happened yet.");
    await db().update(bookings).set({ outcome: value }).where(eq(bookings.id, booking.id));
    await db().insert(bookingLog).values({ bookingId: booking.id, action: value ?? "outcome cleared", actor: user.name });
  });

const profileSchema = z.object({
  name: z.string().trim().min(1, "Please add your name.").max(100),
  title: optional(100),
  slug: z.string().trim().toLowerCase(),
  timeZone,
  personalLink: webUrl,
  address: optional(300),
});

function readHours(form: FormData): WeeklyHours {
  const hours: WeeklyHours = {};
  for (let day = 0; day < 7; day++) {
    if (!form.get(`day${day}`)) continue;
    const [start, end] = [text(form, `start${day}`), text(form, `end${day}`)];
    const time = /^([01]\d|2[0-3]):[0-5]\d$/;
    if (!time.test(start) || !time.test(end) || start >= end) throw new UserError("Each day's end time has to be after its start time.");
    hours[day] = [{ start, end }];
  }
  return hours;
}

export const saveProfile = async (form: FormData) =>
  act("Saved", async () => {
    const user = await requireUser();
    const input = parse(profileSchema, Object.fromEntries(form));
    assertSlug(input.slug);
    const [taken] = await db().select({ id: users.id }).from(users).where(and(eq(users.slug, input.slug), ne(users.id, user.id)));
    if (taken) throw new UserError("Someone else on your team already has that link.");
    await db()
      .update(users)
      .set({ ...input, hours: readHours(form), blockTentative: form.get("blockTentative") === "on" })
      .where(eq(users.id, user.id));
  });

/** Turning something on here only works once they've given permission to send email. Otherwise it starts with signing in again. */
export const setBookingEmails = async (on: boolean) =>
  act(on ? "Booking emails are on" : "Booking emails are off", async () => {
    const user = await requireUser();
    if (on && !user.remindersEnabled && !user.mailEnabled) throw new UserError("Please reload the page and try again.");
    await db().update(users).set({ mailEnabled: on === true }).where(eq(users.id, user.id));
  });

export const setReminders = async (on: boolean) =>
  act(on ? "Reminders are on" : "Reminders are off", async () => {
    const user = await requireUser();
    if (on && !user.mailEnabled && !user.remindersEnabled) throw new UserError("Please reload the page and try again.");
    await db().update(users).set({ remindersEnabled: on === true }).where(eq(users.id, user.id));
  });

const minutes = (max: number) => z.coerce.number("Please enter a number.").int().min(0).max(max);
const typeSchema = z.object({
  name: z.string().trim().min(1, "Please add a name.").max(80),
  slug: z.string().trim().toLowerCase(),
  description: optional(1000),
  duration: z.coerce.number("Please enter a length in minutes.").int().min(5, "Meetings have to be at least 5 minutes.").max(480, "Meetings can be up to 8 hours."),
  interval: z.coerce.number().int().min(5).max(480),
  bufferBefore: minutes(240),
  bufferAfter: minutes(240),
  minNoticeHours: minutes(24 * 60),
  maxDaysAhead: z.coerce.number("Please enter a number of days.").int().min(1).max(365, "People can book up to 365 days ahead."),
  titleTemplate: z.string().trim().min(1, "Please add an invitation title.").max(200),
});

export const saveType = async (id: string | null, form: FormData) =>
  act("Saved", async () => {
    await requireUser("admin");
    const raw = Object.fromEntries(form);
    const input = parse(typeSchema, { ...raw, slug: raw.slug || slugify(String(raw.name ?? "")) });
    assertSlug(input.slug);
    const locations = parse(z.array(z.enum(["online", "link", "phone", "in_person"])).min(1, "Choose at least one way to meet."), form.getAll("locations"));
    let questions;
    try {
      questions = JSON.parse(String(raw.questions || "[]"));
    } catch {
      throw new UserError("Those questions couldn't be read. Please try again.");
    }
    questions = parse(questionList, questions);
    const reminders = [...new Set(form.getAll("reminders").map(Number).filter(Boolean))].sort((a, b) => b - a);
    if (reminders.length > 2 || !reminders.every((m) => REMINDER_TIMES.some(([time]) => time === m))) throw new UserError("Please choose the reminder times again.");
    const hosts = parse(z.array(z.uuid()), form.getAll("hostIds"));
    if (form.get("hosts") === "some" && !hosts.length) throw new UserError("Choose at least one person, or offer it to everyone.");
    const [taken] = await db()
      .select({ id: eventTypes.id })
      .from(eventTypes)
      .where(and(eq(eventTypes.slug, input.slug), ...(id ? [ne(eventTypes.id, uuid(id))] : [])));
    if (taken) throw new UserError("Another meeting type already uses that link.");
    const values = {
      ...input,
      locations,
      questions,
      reminders,
      requirePhone: form.get("requirePhone") === "on",
      active: form.get("active") === "on",
      hostIds: form.get("hosts") === "some" ? hosts : null,
    };
    if (id) await db().update(eventTypes).set(values).where(eq(eventTypes.id, uuid(id)));
    else await db().insert(eventTypes).values(values);
  });

export const deleteType = async (id: string) =>
  act("Deleted", async () => {
    await requireUser("admin");
    await db().delete(eventTypes).where(eq(eventTypes.id, uuid(id)));
  });

const roleSchema = z.enum(["admin", "manager", "member"]);

export const invite = async (form: FormData) =>
  act("Added. Send them the sign-in link.", async () => {
    await requireUser("admin");
    const input = parse(z.object({ email, name: z.string().trim().min(1, "Please add their name.").max(100), role: roleSchema }), Object.fromEntries(form));
    await inviteUser(input.email, input.name, input.role);
  });

export const changeRole = async (id: string, form: FormData) =>
  act("Saved", async () => {
    await requireUser("admin");
    await setRole(uuid(id), parse(roleSchema, form.get("role")) as Role);
  });

export const remove = async (id: string) =>
  act("Removed", async () => {
    const me = await requireUser("admin");
    if (me.id === id) throw new UserError("You can't remove yourself. Ask another admin.");
    await removeUser(uuid(id));
  });

export const signOutEverywhere = async () =>
  act("Signed out everywhere", async () => {
    const user = await requireUser();
    await db().delete(sessions).where(inArray(sessions.userId, [user.id]));
  });

const companySchema = z.object({
  name: z.string().trim().min(1, "Please add your company's name.").max(100),
  accent: z.string().regex(/^#[0-9a-f]{6}$/i, "Please choose a color."),
  address: optional(300),
  privacyUrl: webUrl,
  inviteFooter: optional(2000),
});

/** Trust the file's first bytes, not the type the browser claims. SVG is left out because it can carry scripts. */
function imageType(bytes: Buffer): string | null {
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "image/jpeg";
  if (bytes.toString("latin1", 0, 4) === "RIFF" && bytes.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  return null;
}

export const saveCompany = async (form: FormData) =>
  act("Saved", async () => {
    await requireUser("admin");
    const input = parse(companySchema, Object.fromEntries([...form].filter(([, v]) => typeof v === "string")));
    const file = form.get("logoFile");
    let logo: { logo: string | null; logoType: string | null } | undefined;
    if (form.get("removeLogo") === "on") logo = { logo: null, logoType: null };
    else if (file instanceof File && file.size) {
      if (file.size > 500_000) throw new UserError("Please use a logo under 500 KB.");
      const bytes = Buffer.from(await file.arrayBuffer());
      const type = imageType(bytes);
      if (!type) throw new UserError("Please use a PNG, JPEG or WebP logo.");
      logo = { logo: bytes.toString("base64"), logoType: type };
    }
    const values = { ...input, ...logo };
    await db().insert(company).values({ id: 1, ...values }).onConflictDoUpdate({ target: company.id, set: values });
  });
