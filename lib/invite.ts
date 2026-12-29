import { formatInTimeZone } from "date-fns-tz";
import { manageToken } from "./crypto";
import type { Booking, Company, EventType, User } from "./db/schema";
import { appUrl } from "./env";

export const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const lines = (s: string) => escapeHtml(s).replace(/\r?\n/g, "<br>");

export const manageUrl = (bookingId: string) => `${appUrl()}/m/${manageToken(bookingId)}`;

export function inviteTitle(template: string, values: { meeting: string; guest: string; host: string; company: string }): string {
  return template.replace(/\{(meeting|guest|host|company)\}/g, (_, key: keyof typeof values) => values[key]).slice(0, 200);
}

/** "Ann", "Ann and Bo" or "Ann, Bo, and Cy". */
export const joinNames = (people: { name: string }[]) => new Intl.ListFormat("en-US").format(people.map((p) => p.name));

/** Where the meeting happens, as shown in the calendar event's location. */
export function locationText(location: Booking["location"], host: User, company: Company, phone: string | null): string | null {
  if (location === "link") return host.personalLink;
  if (location === "in_person") return host.address || company.address;
  if (location === "phone") return `Phone call: ${host.name} will call ${phone}`;
  return null;
}

export function inviteHtml(booking: Booking, type: EventType, host: User, hostNames: string, company: Company): string {
  const parts = [`<p>${escapeHtml(type.name)} with ${escapeHtml(hostNames)}, ${escapeHtml(company.name)}</p>`];
  if (type.description) parts.push(`<p>${lines(type.description)}</p>`);
  if (booking.location === "link" && host.personalLink) {
    const link = escapeHtml(host.personalLink);
    parts.push(`<p>Join the call: <a href="${link}">${link}</a></p>`);
  } else if (booking.locationText) parts.push(`<p>${escapeHtml(booking.locationText)}</p>`);
  const details = [`Guest: ${escapeHtml(booking.guestName)} (${escapeHtml(booking.guestEmail)})`];
  if (booking.guestPhone) details.push(`Phone: ${escapeHtml(booking.guestPhone)}`);
  for (const a of booking.answers) details.push(`${escapeHtml(a.question)}: ${lines(a.answer)}`);
  if (booking.notes) details.push(`Notes: ${lines(booking.notes)}`);
  parts.push(`<p>${details.join("<br>")}</p>`);
  // Extra guests see the invitation too, so this link says whose booking it changes.
  parts.push(`<p>Need to make a change? <a href="${manageUrl(booking.id)}">Reschedule or cancel</a></p>`);
  if (company.inviteFooter) parts.push(`<p>${lines(company.inviteFooter)}</p>`);
  return parts.join("\n");
}

export function reminderHtml(booking: Booking, hostNames: string, company: Company): string {
  const parts = [
    `<p>This is a reminder about your meeting with ${escapeHtml(hostNames)}, ${escapeHtml(company.name)}.</p>`,
    `<p><b>${escapeHtml(booking.typeName)}</b><br>${escapeHtml(formatWhen(booking.startsAt, booking.guestTimeZone))}</p>`,
  ];
  if (booking.joinUrl) parts.push(`<p><a href="${escapeHtml(booking.joinUrl)}">Join the video call</a></p>`);
  else if (booking.locationText) parts.push(`<p>${escapeHtml(booking.locationText)}</p>`);
  parts.push(`<p>Can't make it? <a href="${manageUrl(booking.id)}">Reschedule or cancel</a></p>`);
  if (company.inviteFooter) parts.push(`<p>${lines(company.inviteFooter)}</p>`);
  return parts.join("\n");
}

export const formatWhen = (date: Date, timeZone: string) =>
  formatInTimeZone(date, timeZone, "EEEE, MMMM d, yyyy 'at' h:mm a zzz");
