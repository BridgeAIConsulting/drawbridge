"use client";

import { useState } from "react";
import { formatDay, formatTime, SlotPicker, useTimeZone } from "@/components/SlotPicker";
import type { Location, Question } from "@/lib/db/schema";
import { withBase } from "@/lib/base";

interface Booked {
  start: string;
  joinUrl: string | null;
  locationText: string | null;
  manage: string;
}

export function BookingForm({ host, hostName, type, duration, questions, source, requirePhone, locations }: {
  host: string;
  hostName: string;
  type: string;
  duration: number;
  questions: Question[];
  source: string | null;
  requirePhone: boolean;
  locations: { id: Location; label: string }[];
}) {
  const [tz, setTz] = useTimeZone();
  const [slot, setSlot] = useState<string | null>(null);
  const [details, setDetails] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [location, setLocation] = useState<Location>(locations[0].id);
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [booked, setBooked] = useState<Booked | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const answers = Object.fromEntries(questions.map((q) => [q.id, form[`question-${q.id}`] ?? ""]));
    setSending(true);
    setError(null);
    try {
      const res = await fetch(withBase("/api/book"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, answers, source, host, type, start: slot, timeZone: tz, location, extraGuests: form.extraGuests.split(/[\s,;]+/).filter(Boolean) }),
      });
      const data = await res.json();
      if (res.ok) return setBooked(data);
      setError(data.error);
      if (res.status === 409) {
        setDetails(false);
        setSlot(null);
        setRefresh((n) => n + 1);
      }
    } catch {
      setError("We couldn't reach the server. Check your connection and try again.");
    } finally {
      setSending(false);
    }
  }

  if (!tz) return <p className="py-10 text-soft" role="status">Finding available times…</p>;
  const zone = tz.replace(/_/g, " ");

  if (booked) {
    return (
      <div role="status">
        <h2 className="text-3xl font-bold">You&rsquo;re booked with {hostName}</h2>
        <p className="mt-4 text-xl font-semibold">{formatDay(booked.start, tz)} at {formatTime(booked.start, tz)}</p>
        <p className="text-soft">{duration} minutes, {zone} time</p>
        {booked.joinUrl ? (
          <p className="mt-4"><a className="font-semibold underline" href={booked.joinUrl} rel="noopener noreferrer">Video call link</a></p>
        ) : booked.locationText && <p className="mt-4">{booked.locationText}</p>}
        <p className="mt-6">A calendar invitation is on its way to <b>{email}</b>.</p>
        <p className="mt-2">Need to make a change? <a className="font-semibold underline" href={withBase(`/m/${booked.manage}`)}>Reschedule or cancel</a></p>
      </div>
    );
  }

  return (
    <>
      {error && <p role="alert" className="mb-6 rounded-md border border-bad px-4 py-3 text-bad">{error}</p>}
      {/* Both steps stay in the page, so going back and forth never loses the chosen day or anything typed. */}
      <div hidden={details}>
        <SlotPicker query={new URLSearchParams({ host, type }).toString()} tz={tz} onTz={setTz} selected={slot} refresh={refresh}
          onSelect={(s) => { setSlot(s); setError(null); if (s) setDetails(true); }} />
      </div>
      <div hidden={!details || !slot}>
        <form onSubmit={submit} className="max-w-xl">
          <h2 className="text-2xl font-bold">{slot && `${formatDay(slot, tz)} at ${formatTime(slot, tz)}`}</h2>
          <p className="mt-1 text-soft">{zone} time. <button type="button" className="font-semibold text-ink underline" onClick={() => setDetails(false)}>Change time</button></p>
          <div className="mt-6 grid gap-5">
            <label className="font-semibold">Your name<input className="field mt-1 font-normal" name="name" required maxLength={100} autoComplete="name" /></label>
            <label className="font-semibold">Email<input className="field mt-1 font-normal" name="email" type="email" required maxLength={200} autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
            {locations.length > 1 && (
              <fieldset>
                <legend className="font-semibold">How would you like to meet?</legend>
                <div className="mt-1 divide-y divide-line rounded-md border border-[#9a9fa6]">
                  {locations.map((l) => (
                    <label key={l.id} className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2">
                      <input type="radio" name="location" value={l.id} checked={location === l.id} onChange={() => setLocation(l.id)} className="size-4 shrink-0 accent-accent" />
                      {l.label}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            {locations.length === 1 && <p><b>Where:</b> {locations[0].label}</p>}
            {(requirePhone || location === "phone") && (
              <label className="font-semibold">Phone number<input className="field mt-1 font-normal" name="phone" type="tel" required maxLength={40} autoComplete="tel" /></label>
            )}
            {questions.map((q) => {
              const field = { className: "field mt-1 font-normal", name: `question-${q.id}`, required: q.required };
              return (
                <label key={q.id} className="font-semibold">{q.label}{!q.required && <span className="font-normal text-soft"> (optional)</span>}
                  {q.kind === "short" && <input {...field} maxLength={200} />}
                  {q.kind === "long" && <textarea {...field} rows={3} maxLength={2000} />}
                  {q.kind === "choice" && (
                    <select {...field} defaultValue="">
                      <option value="">Choose one</option>
                      {q.options.map((o) => <option key={o}>{o}</option>)}
                    </select>
                  )}
                </label>
              );
            })}
            <label className="font-semibold">Anything we should know? <span className="font-normal text-soft">(optional)</span><textarea className="field mt-1 font-normal" name="notes" rows={3} maxLength={2000} /></label>
            <label className="font-semibold">Invite others <span className="font-normal text-soft">(optional)</span><input className="field mt-1 font-normal" name="extraGuests" placeholder="Email addresses, separated by commas" /></label>
            <div aria-hidden="true" className="absolute -left-[9999px]"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
            <div><button className="btn" disabled={sending}>{sending ? "Booking…" : "Book meeting"}</button></div>
          </div>
        </form>
      </div>
    </>
  );
}
