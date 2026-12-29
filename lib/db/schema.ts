import { boolean, date, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

export type ProviderId = "microsoft" | "google";
/** admin: everything. manager: everyone's meetings. member: their own meetings. */
export type Role = "admin" | "manager" | "member";
/** Something a company asks when people book a type of meeting. */
export interface Question { id: string; label: string; kind: "short" | "long" | "choice"; options: string[]; required: boolean }
export interface Answer { question: string; answer: string }
/** online: Teams or Meet, whichever the host has. link: the host's own video link, such as Zoom. */
export type Location = "online" | "link" | "phone" | "in_person";
/** Opening hours by weekday, 0 = Sunday. Times are HH:mm in the host's time zone. */
export type WeeklyHours = Record<string, { start: string; end: string }[]>;

const at = (name: string) => timestamp(name, { withTimezone: true });

export const company = pgTable("company", {
  id: integer("id").primaryKey().default(1),
  name: text("name").notNull().default("Your company"),
  accent: text("accent").notNull().default("#1d5c4d"),
  logo: text("logo"), // base64
  logoType: text("logo_type"),
  address: text("address"),
  privacyUrl: text("privacy_url"),
  inviteFooter: text("invite_footer"),
});

export const providers = pgTable("providers", {
  id: text("id").$type<ProviderId>().primaryKey(),
  clientId: text("client_id").notNull(),
  clientSecret: text("client_secret").notNull(), // encrypted
  tenantId: text("tenant_id"),
  secretExpiresOn: date("secret_expires_on", { mode: "string" }),
  lastError: text("last_error"),
});

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull().unique(),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    role: text("role").$type<Role>().notNull().default("member"),
    status: text("status").$type<"invited" | "active" | "disabled">().notNull().default("invited"),
    provider: text("provider").$type<ProviderId>(),
    subject: text("subject"),
    title: text("title"),
    timeZone: text("time_zone").notNull().default("America/New_York"),
    hours: jsonb("hours").$type<WeeklyHours>().notNull(),
    personalLink: text("personal_link"),
    address: text("address"),
    blockTentative: boolean("block_tentative").notNull().default(true),
    refreshToken: text("refresh_token"), // encrypted
    accessToken: text("access_token"), // encrypted
    accessExpiresAt: at("access_expires_at"),
    connected: boolean("connected").notNull().default(false),
    /** Email them when someone books, moves or cancels. */
    mailEnabled: boolean("mail_enabled").notNull().default(false),
    /** Send reminders to guests from their mailbox. null = not asked yet. */
    remindersEnabled: boolean("reminders_enabled"),
    lastSyncedAt: at("last_synced_at"),
    createdAt: at("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("users_identity").on(t.provider, t.subject)],
);

export const sessions = pgTable("sessions", {
  tokenHash: text("token_hash").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: at("expires_at").notNull(),
});

export const eventTypes = pgTable("event_types", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  description: text("description"),
  duration: integer("duration").notNull().default(30),
  interval: integer("interval").notNull().default(30),
  bufferBefore: integer("buffer_before").notNull().default(0),
  bufferAfter: integer("buffer_after").notNull().default(0),
  minNoticeHours: integer("min_notice_hours").notNull().default(12),
  maxDaysAhead: integer("max_days_ahead").notNull().default(60),
  locations: jsonb("locations").$type<Location[]>().notNull(),
  requirePhone: boolean("require_phone").notNull().default(false),
  questions: jsonb("questions").$type<Question[]>().notNull().default([]),
  /** Minutes before the meeting. */
  reminders: jsonb("reminders").$type<number[]>().notNull().default([1440]),
  titleTemplate: text("title_template").notNull().default("{meeting}: {guest} and {host}"),
  hostIds: jsonb("host_ids").$type<string[] | null>(), // null = everyone
  active: boolean("active").notNull().default(true),
  createdAt: at("created_at").notNull().defaultNow(),
});

export const bookings = pgTable(
  "bookings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    hostId: uuid("host_id").notNull().references(() => users.id),
    /** Teammates in a group meeting. The host sends the invitation, and these people are invited to it. */
    coHostIds: jsonb("co_host_ids").$type<string[]>().notNull().default([]),
    eventTypeId: uuid("event_type_id").references(() => eventTypes.id, { onDelete: "set null" }),
    typeName: text("type_name").notNull(),
    startsAt: at("starts_at").notNull(),
    endsAt: at("ends_at").notNull(),
    guestName: text("guest_name").notNull(),
    guestEmail: text("guest_email").notNull(),
    guestPhone: text("guest_phone"),
    guestTimeZone: text("guest_time_zone").notNull(),
    extraGuests: jsonb("extra_guests").$type<string[]>().notNull(),
    notes: text("notes"),
    answers: jsonb("answers").$type<Answer[]>().notNull().default([]),
    /** The ?source= tag on the link they used. Only staff see it. */
    source: text("source"),
    location: text("location").$type<Location>().notNull(),
    locationText: text("location_text"),
    joinUrl: text("join_url"),
    provider: text("provider").$type<ProviderId>().notNull(),
    externalId: text("external_id"),
    /** The same on every attendee's calendar, unlike externalId. */
    icalUid: text("ical_uid"),
    status: text("status").$type<"pending" | "confirmed" | "cancelled" | "failed">().notNull().default("pending"),
    /** When the current time was chosen, by booking or by moving the meeting. */
    timeSetAt: at("time_set_at").notNull().defaultNow(),
    outcome: text("outcome").$type<"completed" | "no_show">(),
    createdAt: at("created_at").notNull().defaultNow(),
    updatedAt: at("updated_at").notNull().defaultNow(),
  },
  (t) => [index("bookings_host_start").on(t.hostId, t.startsAt), index("bookings_guest").on(t.guestEmail)],
);

/** One row per reminder for each time a meeting was set to, so moving it means a new reminder. */
export const reminders = pgTable(
  "reminders",
  {
    bookingId: uuid("booking_id").notNull().references(() => bookings.id, { onDelete: "cascade" }),
    startsAt: at("starts_at").notNull(),
    minutes: integer("minutes").notNull(),
    status: text("status").$type<"sending" | "sent" | "failed">().notNull().default("sending"),
    attempts: integer("attempts").notNull().default(1),
  },
  (t) => [primaryKey({ columns: [t.bookingId, t.startsAt, t.minutes] })],
);

export const bookingLog = pgTable(
  "booking_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bookingId: uuid("booking_id").notNull().references(() => bookings.id, { onDelete: "cascade" }),
    action: text("action").notNull(),
    actor: text("actor").notNull(),
    detail: text("detail"),
    at: at("at").notNull().defaultNow(),
  },
  (t) => [index("booking_log_booking").on(t.bookingId)],
);

export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  resetAt: at("reset_at").notNull(),
});

export type Company = typeof company.$inferSelect;
export type Provider = typeof providers.$inferSelect;
export type User = typeof users.$inferSelect;
export type EventType = typeof eventTypes.$inferSelect;
export type Booking = typeof bookings.$inferSelect;
