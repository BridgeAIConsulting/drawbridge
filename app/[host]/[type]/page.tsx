import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BookingFrame } from "@/components/BookingFrame";
import { findOffering, hostPath, isBookable, locationsFor } from "@/lib/bookings";
import { getCompany } from "@/lib/company";
import { PROVIDERS } from "@/lib/providers";
import { BookingForm } from "./BookingForm";
import { joinNames } from "@/lib/invite";
import { cleanSource, withSource } from "@/lib/source";

type Props = { params: Promise<{ host: string; type: string }>; searchParams: Promise<{ source?: string | string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { host, type } = await params;
  const found = await findOffering(host, type);
  return found ? { title: `${found.type.name} with ${joinNames(found.hosts)}` } : {};
}

export default async function BookPage({ params, searchParams }: Props) {
  const slugs = await params;
  const found = await findOffering(slugs.host, slugs.type);
  if (!found) notFound();
  const { hosts, type } = found;
  const host = hosts[0];
  const source = cleanSource((await searchParams).source);
  const names = joinNames(hosts);
  const [company, locations] = await Promise.all([getCompany(), locationsFor(host, type)]);
  const ready = hosts.every(isBookable) && locations.length > 0;
  const labels = {
    online: host.provider ? PROVIDERS[host.provider].videoLabel : "Video call",
    link: "Video call",
    phone: `Phone (${host.name} calls you)`,
    in_person: `In person${host.address || company.address ? `: ${host.address || company.address}` : ""}`,
  };
  return (
    <BookingFrame
      company={company}
      side={
        <>
          <Link href={withSource(hostPath(hosts), source)} className="text-soft underline underline-offset-4 hover:text-ink">{names}</Link>
          <h1 className="mt-2 text-3xl leading-tight lg:text-4xl font-bold">{type.name}</h1>
          <p className="mt-3 text-lg text-soft">{type.duration} minutes</p>
          {type.description && <p className="mt-5 whitespace-pre-line">{type.description}</p>}
        </>
      }
    >
      {ready ? (
        <BookingForm
          host={hostPath(hosts).slice(1)}
          hostName={names}
          type={type.slug}
          duration={type.duration}
          questions={type.questions}
          source={source}
          requirePhone={type.requirePhone}
          locations={locations.map((id) => ({ id, label: labels[id] }))}
        />
      ) : (
        <p>{names} {hosts.length > 1 ? "can’t be booked together" : "isn’t taking bookings"} right now. Please contact them directly.</p>
      )}
    </BookingFrame>
  );
}
