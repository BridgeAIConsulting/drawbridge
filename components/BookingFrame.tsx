import type { Company } from "@/lib/db/schema";
import { Brand } from "./Brand";

/** Guest-facing layout: who and what on the left, the task on the right, on one centered sheet. */
export function BookingFrame({ company, side, children }: { company: Company; side: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col lg:bg-wash lg:px-8 lg:py-10">
      <div className="mx-auto w-full max-w-7xl lg:my-auto lg:grid lg:min-h-[38rem] lg:grid-cols-[20rem_minmax(0,1fr)] lg:rounded-2xl lg:border lg:border-line lg:bg-white">
        <aside className="border-b border-line px-5 py-7 sm:px-8 lg:border-r lg:border-b-0 lg:p-10">
          <Brand company={company} large />
          <div className="mt-6 lg:mt-10">{side}</div>
        </aside>
        <main className="min-w-0 px-5 py-8 sm:px-8 lg:p-10">{children}</main>
      </div>
      {company.privacyUrl && (
        <footer className="mx-auto w-full max-w-7xl px-5 pb-8 text-sm text-soft sm:px-8 lg:mt-5 lg:px-0 lg:pb-0">
          <a className="underline" href={company.privacyUrl} target="_blank" rel="noopener noreferrer">Privacy policy</a>
        </footer>
      )}
    </div>
  );
}
