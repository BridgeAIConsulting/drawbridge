"use client";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="mx-auto max-w-xl px-5 py-24">
      <h1 className="text-3xl font-bold">Something went wrong</h1>
      <p className="mt-3 text-soft">Please try again. If it keeps happening, let the person who sent you here know.</p>
      <button className="btn mt-6" onClick={reset}>Try again</button>
    </main>
  );
}
