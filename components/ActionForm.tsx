"use client";

import { useContext, useState, useTransition } from "react";
import { Done, OnSaved } from "./SaveCard";

export type ActionResult = { ok: boolean; message: string };

/** Runs a server action and shows the result. Unlike <form action>, a failed save keeps what was typed. */
export function ActionForm({ action, submit, plain, confirm, className = "", children }: {
  action: (form: FormData) => Promise<ActionResult>;
  submit: string;
  plain?: boolean;
  confirm?: string;
  className?: string;
  children?: React.ReactNode;
}) {
  const [result, setResult] = useState<ActionResult | null>(null);
  const [busy, start] = useTransition();
  const onSaved = useContext(OnSaved);
  return (
    <form
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        if (confirm && !window.confirm(confirm)) return;
        const form = new FormData(e.currentTarget);
        setResult(null);
        start(async () => {
          try {
            const outcome = await action(form);
            if (outcome.ok && onSaved) onSaved(outcome.message);
            else setResult(outcome);
          } catch {
            setResult({ ok: false, message: "We couldn't reach the server. Please try again." });
          }
        });
      }}
    >
      {children}
      <div className="flex flex-wrap items-center gap-3">
        <button className={plain ? "btn-plain" : "btn"} disabled={busy}>{busy ? "Working…" : submit}</button>
        {result && (result.ok ? <p role="status"><Done>{result.message}</Done></p> : <p role="alert" className="text-bad">{result.message}</p>)}
      </div>
    </form>
  );
}
