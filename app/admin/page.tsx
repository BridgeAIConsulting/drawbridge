import type { Metadata } from "next";
import { and, asc, count, desc, eq, getTableColumns, gte, inArray, lt, or } from "drizzle-orm";
import { formatInTimeZone } from "date-fns-tz";
import Link from "next/link";
import { Fragment } from "react";
import { ActionForm } from "@/components/ActionForm";
import { isCoHost, syncHost, typesFor } from "@/lib/bookings";
import { manageToken } from "@/lib/crypto";
import { db } from "@/lib/db";
import { bookingLog, bookings, users } from "@/lib/db/schema";
import { PROVIDERS } from "@/lib/providers";
import { atLeast, requirePage } from "@/lib/session";
import { TurnOnMail } from "@/components/MailSwitch";
import { cancelMeeting, setOutcome, setReminders } from "./actions";
import { withBase } from "@/lib/base";
import { joinNames } from "@/lib/invite";

export const metadata: Metadata = { title: "Meetings" };
const PAGE = 50;
const SOURCE_DAYS = 90;

const ACTIONS: Record<string, string> = { no_show: "marked as a no-show", completed: "marked as completed", reminded: "sent a reminder", reminder_failed: "couldn't send a reminder" };

export default async function MeetingsPage({ searchParams }: { searchParams: Promise<{ view?: string; host?: string; page?: string }> }) {
  const user = await requirePage();
  const query = await searchParams;
  const past = query.view === "past";
  const page = Math.max(1, Number.parseInt(query.page ?? "1", 10) || 1);
  const everyone = atLeast(user, "manager");
  const team = everyone ? await db().select().from(users).where(inArray(users.status, ["active", "disabled"])).orderBy(users.name) : [user];
  const picked = everyone ? team.find((t) => t.id === query.host) : user;

  // Pick up anything people changed directly in Outlook or Google. One unreachable calendar shouldn't hide the rest.
  const toCheck = picked
    ? [picked, ...(await db().selectDistinctOn([users.id], getTableColumns(users)).from(users).innerJoin(bookings, eq(bookings.hostId, users.id)).where(and(isCoHost(picked.id), gte(bookings.endsAt, new Date()))))]
    : team;
  const stale = (await Promise.allSettled(toCheck.map((h) => syncHost(h)))).some((r) => r.status === "rejected");

  const askReminders = user.connected && user.remindersEnabled === null && (await typesFor(user)).some((t) => t.reminders.length);
  const now = new Date();
  const theirs = picked ? [or(eq(bookings.hostId, picked.id), isCoHost(picked.id))] : [];
  const rows = await db()
    .select({ booking: bookings, host: users })
    .from(bookings)
    .innerJoin(users, eq(users.id, bookings.hostId))
    .where(and(
      inArray(bookings.status, ["confirmed", "cancelled"]),
      past ? lt(bookings.endsAt, now) : gte(bookings.endsAt, now),
      ...theirs,
    ))
    .orderBy(past ? desc(bookings.startsAt) : asc(bookings.startsAt))
    .limit(PAGE + 1)
    .offset((page - 1) * PAGE);
  const sources = await db()
    .select({ source: bookings.source, total: count() })
    .from(bookings)
    .where(and(eq(bookings.status, "confirmed"), gte(bookings.createdAt, new Date(now.getTime() - SOURCE_DAYS * 86_400_000)), ...theirs))
    .groupBy(bookings.source)
    .orderBy(desc(count()), asc(bookings.source));
  const shown = rows.slice(0, PAGE);
  const coHostIds = [...new Set(shown.flatMap((r) => r.booking.coHostIds))];
  const names = new Map(
    coHostIds.length ? (await db().select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, coHostIds))).map((u) => [u.id, u]) : [],
  );
  const history = shown.length
    ? await db().select().from(bookingLog).where(inArray(bookingLog.bookingId, shown.map((r) => r.booking.id))).orderBy(bookingLog.at)
    : [];
  const link = (change: Record<string, string>) =>
    `/admin?${new URLSearchParams({ ...(past ? { view: "past" } : {}), ...(picked && everyone ? { host: picked.id } : {}), ...change })}`;
  const days = new Map<string, typeof shown>();
  for (const row of shown) {
    const day = formatInTimeZone(row.booking.startsAt, user.timeZone, "EEEE, MMMM d, yyyy");
    days.set(day, [...(days.get(day) ?? []), row]);
  }

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4 pt-6 pb-8">
        <h1 className="text-4xl font-bold">{past ? "Past meetings" : "Upcoming meetings"}</h1>
        <div className="flex flex-wrap items-center gap-3">
          {everyone && (
            <form className="flex gap-2" action={withBase("/admin")}>
              {past && <input type="hidden" name="view" value="past" />}
              <select className="field" name="host" defaultValue={picked?.id ?? ""} aria-label="Whose meetings">
                <option value="">Everyone</option>
                {team.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
              <button className="btn-plain">Show</button>
            </form>
          )}
          <Link className="btn-plain" href={past ? `/admin${picked && everyone ? `?host=${picked.id}` : ""}` : link({ view: "past" })}>{past ? "See upcoming" : "See past"}</Link>
        </div>
      </div>
      {stale && <p role="alert" className="mb-6 text-soft">Some calendars couldn&rsquo;t be checked just now, so very recent changes may be missing.</p>}
      {askReminders && (
        <div className="mb-6 flex flex-wrap items-center gap-3 rounded-md bg-wash p-4">
          <p className="min-w-60 flex-1"><b>Send reminders to your guests?</b> They come from your own mailbox, so Drawbridge needs permission to send email as you.</p>
          <TurnOnMail user={user} kind="reminders" label="Turn on reminders" action={setReminders.bind(null, true)} />
          <ActionForm action={setReminders.bind(null, false)} submit="Not now" plain />
        </div>
      )}
      {!shown.length && (
        <div className="border-t border-line py-10">
          <p>{past ? "No past meetings yet." : "Nothing booked yet."}</p>
          {!past && <p className="mt-2 text-soft">Share <Link className="underline" href="/admin/profile">your booking page</Link> to get started.</p>}
        </div>
      )}
      {[...days].map(([day, items]) => (
        <section key={day} className="grid gap-x-10 border-t border-line py-6 lg:grid-cols-[15rem_minmax(0,1fr)]">
          <h2 className="font-bold">{day}</h2>
          <ul className="divide-y divide-line">
            {items.map(({ booking: b, host }) => {
              const cancelled = b.status === "cancelled";
              const video = b.location === "online" ? PROVIDERS[b.provider].videoLabel : "Video call";
              return (
                <li key={b.id} className="py-4 first:pt-0">
                  <details>
                    <summary className="grid list-none gap-x-6 gap-y-1 sm:grid-cols-[6rem_minmax(0,1fr)_auto]">
                      <span className="font-semibold tabular-nums">{formatInTimeZone(b.startsAt, user.timeZone, "h:mm a")}</span>
                      <span>
                        <span className={`font-semibold ${cancelled ? "line-through" : ""}`}>{b.guestName}</span>
                        <span className="block text-soft">{b.typeName}{everyone || b.coHostIds.length ? ` with ${joinNames([host, ...b.coHostIds.map((id) => names.get(id)!)])}` : ""}</span>
                      </span>
                      <span className="text-soft">{cancelled ? "Cancelled" : b.outcome === "no_show" ? "No-show" : b.outcome === "completed" ? "Completed" : "Details"}</span>
                    </summary>
                    <div className="mt-4 rounded-md bg-wash p-5">
                      <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-[minmax(6rem,12rem)_minmax(0,1fr)] [&_dt]:text-soft">
                        <dt>Email</dt><dd className="break-words"><a className="underline" href={`mailto:${b.guestEmail}`}>{b.guestEmail}</a></dd>
                        {b.guestPhone && <><dt>Phone</dt><dd><a className="underline" href={`tel:${b.guestPhone.replace(/[^\d+]/g, "")}`}>{b.guestPhone}</a></dd></>}
                        <dt>Where</dt><dd className="break-words">{b.joinUrl ? <a className="underline" href={b.joinUrl} rel="noopener noreferrer">{video}</a> : (b.locationText ?? video)}</dd>
                        {b.extraGuests.length > 0 && <><dt>Also invited</dt><dd className="break-words">{b.extraGuests.join(", ")}</dd></>}
                        {b.answers.map((a) => <Fragment key={a.question}><dt className="break-words">{a.question}</dt><dd className="break-words whitespace-pre-line">{a.answer}</dd></Fragment>)}
                        {b.notes && <><dt>Notes</dt><dd className="break-words whitespace-pre-line">{b.notes}</dd></>}
                        {b.source && <><dt>Source</dt><dd>{b.source}</dd></>}
                        <dt>History</dt>
                        <dd>{history.filter((h) => h.bookingId === b.id).map((h) => (
                          <span key={h.id} className="block">{h.actor === "Calendar" ? `Host ${h.action} it in their calendar` : `${h.actor} ${ACTIONS[h.action] ?? h.action}`}, {formatInTimeZone(h.at, user.timeZone, "MMM d, h:mm a")}{h.action === "cancelled" && h.detail ? `: ${h.detail}` : ""}</span>
                        ))}</dd>
                      </dl>
                      {!cancelled && b.startsAt > now && (
                        <div className="mt-5 flex flex-wrap items-end gap-3 border-t border-line pt-5">
                          <a className="btn-plain" href={withBase(`/m/${manageToken(b.id)}`)}>Reschedule</a>
                          <ActionForm action={cancelMeeting.bind(null, b.id)} submit="Cancel meeting" plain className="flex flex-1 flex-wrap items-end gap-3" confirm={`Cancel the meeting with ${b.guestName}? They'll be emailed.`}>
                            <label className="min-w-48 flex-1 text-sm">Message to the guest (optional)<input className="field mt-1" name="message" maxLength={500} /></label>
                          </ActionForm>
                        </div>
                      )}
                      {!cancelled && b.startsAt <= now && (
                        <div className="mt-5 flex flex-wrap gap-3 border-t border-line pt-5">
                          {b.outcome !== "completed" && <ActionForm action={setOutcome.bind(null, b.id, "completed")} submit="Mark completed" plain />}
                          {b.outcome !== "no_show" && <ActionForm action={setOutcome.bind(null, b.id, "no_show")} submit="Mark no-show" plain />}
                          {b.outcome && <ActionForm action={setOutcome.bind(null, b.id, null)} submit="Clear" plain />}
                        </div>
                      )}
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {sources.some((s) => s.source) && (
        <section className="grid gap-x-10 gap-y-3 border-t border-line py-6 lg:grid-cols-[15rem_minmax(0,1fr)]">
          <div>
            <h2 className="font-bold">Where bookings came from</h2>
            <p className="text-sm text-soft">Booked in the last {SOURCE_DAYS} days, not counting cancelled meetings.</p>
          </div>
          <table className="w-full max-w-sm self-start">
            <thead className="sr-only"><tr><th>Source</th><th>Bookings</th></tr></thead>
            <tbody className="divide-y divide-line">
              {sources.map((s) => <tr key={s.source ?? ""}><td className="py-2 break-all">{s.source ?? <span className="text-soft">No source</span>}</td><td className="py-2 text-right tabular-nums">{s.total}</td></tr>)}
            </tbody>
          </table>
        </section>
      )}
      {(page > 1 || rows.length > PAGE) && (
        <div className="flex gap-3 border-t border-line pt-6">
          {page > 1 && <Link className="btn-plain" href={link({ page: String(page - 1) })}>Previous</Link>}
          {rows.length > PAGE && <Link className="btn-plain" href={link({ page: String(page + 1) })}>Next</Link>}
        </div>
      )}
    </>
  );
}
