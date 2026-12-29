import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BookingFrame } from "@/components/BookingFrame";
import { findHosts, hostPath, isBookable, typesFor } from "@/lib/bookings";
import { getCompany } from "@/lib/company";
import { joinNames } from "@/lib/invite";
import { cleanSource, withSource } from "@/lib/source";

type Props = { params: Promise<{ host: string }>; searchParams: Promise<{ source?: string | string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const hosts = await findHosts((await params).host);
  return hosts ? { title: `Meet with ${joinNames(hosts)}` } : {};
}

export default async function HostPage({ params, searchParams }: Props) {
  const hosts = await findHosts((await params).host);
  if (!hosts) notFound();
  const source = cleanSource((await searchParams).source);
  const names = joinNames(hosts);
  const [company, types] = await Promise.all([getCompany(), typesFor(...hosts)]);
  return (
    <BookingFrame
      company={company}
      side={
        <>
          <h1 className="text-3xl leading-tight lg:text-4xl font-bold">{names}</h1>
          {hosts.length === 1 && hosts[0].title && <p className="mt-2 text-soft">{hosts[0].title}</p>}
        </>
      }
    >
      {!hosts.every(isBookable) || !types.length ? (
        <p>{names} {hosts.length > 1 ? "can’t be booked together" : "isn’t taking bookings"} right now. Please contact them directly.</p>
      ) : (
        <>
          <h2 className="text-2xl font-bold">What would you like to meet about?</h2>
          <ul className="mt-6 divide-y divide-line border-y border-line">
            {types.map((t) => (
              <li key={t.id}>
                <Link href={withSource(`${hostPath(hosts)}/${t.slug}`, source)} className="group flex items-start justify-between gap-6 py-5">
                  <span>
                    <span className="text-lg font-semibold group-hover:underline">{t.name}</span>
                    {t.description && <span className="mt-1 block whitespace-pre-line text-soft">{t.description}</span>}
                  </span>
                  <span className="shrink-0 pt-0.5 text-soft">{t.duration} min</span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </BookingFrame>
  );
}
