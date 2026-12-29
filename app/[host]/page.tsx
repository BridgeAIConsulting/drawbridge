import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BookingFrame } from "@/components/BookingFrame";
import { findHost, isBookable, typesFor } from "@/lib/bookings";
import { getCompany } from "@/lib/company";

type Props = { params: Promise<{ host: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const host = await findHost((await params).host);
  return host ? { title: `Meet with ${host.name}` } : {};
}

export default async function HostPage({ params }: Props) {
  const host = await findHost((await params).host);
  if (!host) notFound();
  const [company, types] = await Promise.all([getCompany(), typesFor(host)]);
  return (
    <BookingFrame
      company={company}
      side={
        <>
          <h1 className="text-4xl leading-tight font-bold">{host.name}</h1>
          {host.title && <p className="mt-2">{host.title}</p>}
        </>
      }
    >
      {!isBookable(host) || !types.length ? (
        <p>{host.name} isn&rsquo;t taking bookings right now. Please contact them directly.</p>
      ) : (
        <>
          <h2 className="text-2xl font-bold">What would you like to meet about?</h2>
          <ul className="mt-6 divide-y divide-line border-y border-line">
            {types.map((t) => (
              <li key={t.id}>
                <Link href={`/${host.slug}/${t.slug}`} className="group flex items-start justify-between gap-6 py-5">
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
