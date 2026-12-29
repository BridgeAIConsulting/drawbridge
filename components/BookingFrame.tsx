import type { Company } from "@/lib/db/schema";
import { Brand } from "./Brand";

/** Guest-facing layout: the company's color down the side, the task on white beside it. */
export function BookingFrame({ company, side, children }: { company: Company; side: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[minmax(16rem,22rem)_minmax(0,1fr)]">
      <aside className="flex flex-col gap-8 bg-accent px-6 py-8 text-onaccent md:px-9 md:py-12">
        <Brand company={company} onAccent />
        <div>{side}</div>
      </aside>
      <main className="flex min-w-0 flex-col px-5 py-8 md:px-12 md:py-12">
        <div className="w-full max-w-3xl flex-1">{children}</div>
        {company.privacyUrl && (
          <footer className="mt-12 text-sm text-soft">
            <a className="underline" href={company.privacyUrl} target="_blank" rel="noopener noreferrer">Privacy policy</a>
          </footer>
        )}
      </main>
    </div>
  );
}
