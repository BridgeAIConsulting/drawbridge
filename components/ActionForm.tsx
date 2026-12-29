"use client";

import { useState, useTransition } from "react";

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
            setResult(await action(form));
          } catch {
            setResult({ ok: false, message: "We couldn't reach the server. Please try again." });
          }
        });
      }}
    >
      {children}
      <div className="flex flex-wrap items-center gap-3">
        <button className={plain ? "btn-plain" : "btn"} disabled={busy}>{busy ? "Working…" : submit}</button>
        {result && <p role={result.ok ? "status" : "alert"} className={result.ok ? "text-soft" : "text-bad"}>{result.message}</p>}
      </div>
    </form>
  );
}
