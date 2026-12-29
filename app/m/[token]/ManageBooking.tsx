"use client";

import { useState } from "react";
import { formatDay, formatTime, SlotPicker, useTimeZone } from "@/components/SlotPicker";
import { withBase } from "@/lib/base";

export function ManageBooking(props: {
  token: string;
  start: string;
  minutes: number;
  cancelled: boolean;
  past: boolean;
  canReschedule: boolean;
  joinUrl: string | null;
  locationText: string | null;
  bookAgain: string | null;
}) {
  const [tz, setTz] = useTimeZone();
  const [start, setStart] = useState(props.start);
  const [cancelled, setCancelled] = useState(props.cancelled);
  const [mode, setMode] = useState<"view" | "reschedule" | "cancel">("view");
  const [slot, setSlot] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);

  async function send(change: object, onDone: (data: { start: string }) => void) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(withBase("/api/manage"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: props.token, ...change }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error);
        setSlot(null);
        setRefresh((n) => n + 1);
        return;
      }
      setMode("view");
      onDone(data);
    } catch {
      setError("We couldn't reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (!tz) return null;
  const again = props.bookAgain && <p className="mt-6"><a className="btn" href={withBase(props.bookAgain)}>Book another time</a></p>;
  if (cancelled) {
    return (
      <div role="status">
        <h2 className="text-3xl font-bold">This meeting is cancelled</h2>
        <p className="mt-3 text-soft">It was set for {formatDay(start, tz)} at {formatTime(start, tz)}.</p>
        {again}
      </div>
    );
  }

  return (
    <>
      {done && <p role="status" className="mb-6 rounded-md bg-wash px-4 py-3 font-semibold">{done}</p>}
      <h2 className="text-3xl font-bold">{formatDay(start, tz)} at {formatTime(start, tz)}</h2>
      <p className="mt-1 text-soft">{props.minutes} minutes, {tz.replace(/_/g, " ")} time</p>
      {props.joinUrl ? (
        <p className="mt-4"><a className="font-semibold underline" href={props.joinUrl} rel="noopener noreferrer">Video call link</a></p>
      ) : props.locationText && <p className="mt-4">{props.locationText}</p>}
      {error && <p role="alert" className="mt-6 rounded-md border border-bad px-4 py-3 text-bad">{error}</p>}

      {props.past ? again : mode === "view" ? (
        <div className="mt-8 flex flex-wrap gap-3">
          {props.canReschedule && <button className="btn" onClick={() => { setDone(null); setMode("reschedule"); }}>Reschedule</button>}
          <button className="btn-plain" onClick={() => { setDone(null); setMode("cancel"); }}>Cancel meeting</button>
        </div>
      ) : mode === "cancel" ? (
        <div className="mt-8 max-w-xl">
          <label className="font-semibold">Add a message <span className="font-normal text-soft">(optional)</span>
            <textarea className="field mt-1 font-normal" rows={3} maxLength={500} value={message} onChange={(e) => setMessage(e.target.value)} />
          </label>
          <div className="mt-4 flex flex-wrap gap-3">
            <button className="btn" disabled={busy} onClick={() => send({ action: "cancel", message }, () => setCancelled(true))}>{busy ? "Cancelling…" : "Cancel this meeting"}</button>
            <button className="btn-plain" disabled={busy} onClick={() => setMode("view")}>Keep it</button>
          </div>
        </div>
      ) : (
        <div className="mt-8">
          <SlotPicker query={new URLSearchParams({ manage: props.token }).toString()} tz={tz} onTz={setTz} selected={slot} onSelect={setSlot} refresh={refresh} />
          <div className="mt-6 flex flex-wrap gap-3">
            <button className="btn" disabled={!slot || busy} onClick={() => send({ action: "reschedule", start: slot }, (d) => { setStart(d.start); setSlot(null); setDone("Your meeting has moved. An updated invitation is on its way."); })}>
              {busy ? "Moving…" : slot ? `Move to ${formatDay(slot, tz)}, ${formatTime(slot, tz)}` : "Pick a new time"}
            </button>
            <button className="btn-plain" disabled={busy} onClick={() => { setMode("view"); setSlot(null); }}>Keep the current time</button>
          </div>
        </div>
      )}
    </>
  );
}
