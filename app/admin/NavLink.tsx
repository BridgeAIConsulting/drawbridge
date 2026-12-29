"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
  const active = usePathname() === href;
  return (
    <Link href={href} aria-current={active ? "page" : undefined}
      className={`flex min-h-11 items-center border-b-2 font-semibold ${active ? "border-accent" : "border-transparent text-soft hover:text-ink"}`}>
      {children}
    </Link>
  );
}
