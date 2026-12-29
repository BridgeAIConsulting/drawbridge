export function Field({ label, hint, children }: { label: string; hint?: React.ReactNode; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="font-semibold">{label}</span>
      {hint && <span className="block text-sm text-soft">{hint}</span>}
      <span className="mt-1 block">{children}</span>
    </label>
  );
}

export function Check({ name, label, value, defaultChecked }: { name: string; label: string; value?: string; defaultChecked?: boolean }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3">
      <input type="checkbox" name={name} value={value ?? "on"} defaultChecked={defaultChecked} className="size-4 shrink-0 accent-accent" />
      {label}
    </label>
  );
}

export function Section({ title, intro, children }: { title: string; intro?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="grid gap-x-10 gap-y-5 border-t border-line py-9 lg:grid-cols-[15rem_minmax(0,40rem)]">
      <div>
        <h2 className="text-lg font-bold">{title}</h2>
        {intro && <div className="mt-1 text-soft">{intro}</div>}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}
