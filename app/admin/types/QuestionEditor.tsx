"use client";

import { useState } from "react";
import type { Question } from "@/lib/db/schema";

const MAX = 5;

/** Edits the list and hands it to the form as one hidden field. */
export function QuestionEditor({ initial }: { initial: Question[] }) {
  // Choices stay as raw text while typing, so new lines aren't eaten.
  const [list, setList] = useState(() => initial.map((q) => ({ ...q, options: q.options.join("\n") })));
  const change = (id: string, values: Partial<(typeof list)[number]>) => setList((l) => l.map((q) => (q.id === id ? { ...q, ...values } : q)));
  const moveUp = (i: number) => setList((l) => l.map((q, k) => (k === i - 1 ? l[i] : k === i ? l[i - 1] : q)));
  const add = () => setList((l) => [...l, { id: Math.random().toString(36).slice(2, 12), label: "", kind: "short", options: "", required: false }]);
  return (
    <fieldset>
      <legend className="font-semibold">Your own questions</legend>
      <p className="text-sm text-soft">Optional, up to {MAX}. Everyone on the invitation can see the answers, so don&rsquo;t ask for anything sensitive.</p>
      <input type="hidden" name="questions" value={JSON.stringify(list.map((q) => ({ ...q, options: q.options.split("\n") })))} />
      {list.map((q, i) => (
        <div key={q.id} className="mt-3 grid gap-3 rounded-md bg-wash p-4" role="group" aria-label={`Question ${i + 1}`}>
          <label className="font-semibold">Question {i + 1}
            <input className="field mt-1 font-normal" required maxLength={200} value={q.label} onChange={(e) => change(q.id, { label: e.target.value })} />
          </label>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <select className="field max-w-48" aria-label="Kind of answer" value={q.kind} onChange={(e) => change(q.id, { kind: e.target.value as Question["kind"] })}>
              <option value="short">Short answer</option>
              <option value="long">Long answer</option>
              <option value="choice">Pick from a list</option>
            </select>
            <label className="flex min-h-11 cursor-pointer items-center gap-3">
              <input type="checkbox" className="size-4 shrink-0 accent-accent" checked={q.required} onChange={(e) => change(q.id, { required: e.target.checked })} />
              Required
            </label>
          </div>
          {q.kind === "choice" && (
            <label className="font-semibold">Choices, one per line
              <textarea className="field mt-1 font-normal" rows={4} required value={q.options} onChange={(e) => change(q.id, { options: e.target.value })} />
            </label>
          )}
          <div className="flex gap-4">
            {i > 0 && <button type="button" className="min-h-11 font-semibold underline" onClick={() => moveUp(i)}>Move up</button>}
            <button type="button" className="min-h-11 font-semibold underline" onClick={() => setList((l) => l.filter((x) => x.id !== q.id))}>Remove</button>
          </div>
        </div>
      ))}
      {list.length < MAX && <button type="button" className="btn-plain mt-3" onClick={add}>Add a question</button>}
    </fieldset>
  );
}
