import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BookingFrame } from "@/components/BookingFrame";
import { hostPath, loadBooking, syncBooking } from "@/lib/bookings";
import { getCompany } from "@/lib/company";
import { readManageToken } from "@/lib/crypto";
import { ManageBooking } from "./ManageBooking";
import { joinNames } from "@/lib/invite";

export const metadata: Metadata = { title: "Your meeting" };

export default async function ManagePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const id = readManageToken(decodeURIComponent(token));
  const loaded = id ? await loadBooking(id) : null;
  if (!loaded || ["pending", "failed"].includes(loaded.booking.status)) notFound();
  const { host, coHosts, type } = loaded;
  const hosts = [host, ...coHosts];
  // If the calendar can't be reached, show what we last knew rather than an error.
  const booking = await syncBooking(loaded.booking, host).catch(() => loaded.booking);
  return (
    <BookingFrame
      company={await getCompany()}
      side={
        <>
          <p className="text-soft">{joinNames(hosts)}</p>
          <h1 className="mt-2 text-3xl leading-tight lg:text-4xl font-bold">{booking.typeName}</h1>
        </>
      }
    >
      <ManageBooking
        token={decodeURIComponent(token)}
        start={booking.startsAt.toISOString()}
        minutes={Math.round((booking.endsAt.getTime() - booking.startsAt.getTime()) / 60_000)}
        cancelled={booking.status === "cancelled"}
        past={booking.startsAt < new Date()}
        canReschedule={Boolean(type) && hosts.every((h) => h.connected)}
        joinUrl={booking.joinUrl}
        locationText={booking.locationText}
        bookAgain={type?.active && host.status === "active" ? `${hostPath(hosts)}/${type.slug}` : null}
      />
    </BookingFrame>
  );
}

