import { Brand } from "@/components/Brand";
import { getCompany, getProviders } from "@/lib/company";
import { PROVIDERS } from "@/lib/providers";
import { atLeast, requirePage } from "@/lib/session";
import { signOut } from "./actions";
import { NavLink } from "./NavLink";
import { withBase } from "@/lib/base";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePage();
  const [company, providers] = await Promise.all([getCompany(), getProviders()]);
  const admin = atLeast(user, "admin");
  const soon = Date.now() + 30 * 86_400_000;
  const warnings = admin
    ? providers.flatMap((p) => {
        const name = PROVIDERS[p.id].label;
        if (p.lastError) return [`${name} is rejecting this site's client secret, so bookings are failing. Add a new one in Company.`];
        if (p.secretExpiresOn && new Date(p.secretExpiresOn).getTime() < soon) return [`The ${name} client secret expires on ${p.secretExpiresOn}. Add a new one in Company before then.`];
        return [];
      })
    : [];
  return (
    <div className="mx-auto max-w-6xl px-5">
      <header className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3 py-5">
        <Brand company={company} />
        <nav className="flex flex-wrap items-center gap-x-6">
          <NavLink href="/admin">Meetings</NavLink>
          <NavLink href="/admin/profile">My booking page</NavLink>
          {admin && <NavLink href="/admin/types">Meeting types</NavLink>}
          {admin && <NavLink href="/admin/people">People</NavLink>}
          {admin && <NavLink href="/admin/company">Company</NavLink>}
          <form action={signOut}><button className="min-h-11 text-soft hover:underline">Sign out</button></form>
        </nav>
      </header>
      {!user.connected && (
        <p role="alert" className="mb-4 rounded-md border border-bad px-4 py-3">
          <b className="text-bad">Your calendar is disconnected, so nobody can book you.</b>{" "}
          {user.provider && <a className="font-semibold underline" href={withBase(`/api/auth/${user.provider}/start?consent=1`)}>Reconnect it</a>}
        </p>
      )}
      {warnings.map((w) => <p key={w} role="alert" className="mb-4 rounded-md border border-bad px-4 py-3">{w}</p>)}
      <main className="pb-20">{children}</main>
    </div>
  );
}
