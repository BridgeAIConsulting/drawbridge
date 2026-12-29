import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BookingFrame } from "@/components/BookingFrame";
import { loadBooking, syncBooking } from "@/lib/bookings";
import { getCompany } from "@/lib/company";
import { readManageToken } from "@/lib/crypto";
import { ManageBooking } from "./ManageBooking";

export const metadata: Metadata = { title: "Your meeting" };

export default async function ManagePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const id = readManageToken(decodeURIComponent(token));
  const loaded = id ? await loadBooking(id) : null;
  if (!loaded || ["pending", "failed"].includes(loaded.booking.status)) notFound();
  const { host, type } = loaded;
  // If the calendar can't be reached, show what we last knew rather than an error.
  const booking = await syncBooking(loaded.booking, host).catch(() => loaded.booking);
  return (
    <BookingFrame
      company={await getCompany()}
      side={
        <>
          <p>{host.name}</p>
          <h1 className="mt-2 text-4xl leading-tight font-bold">{booking.typeName}</h1>
        </>
      }
    >
      <ManageBooking
        token={decodeURIComponent(token)}
        start={booking.startsAt.toISOString()}
        minutes={Math.round((booking.endsAt.getTime() - booking.startsAt.getTime()) / 60_000)}
        cancelled={booking.status === "cancelled"}
        past={booking.startsAt < new Date()}
        canReschedule={Boolean(type) && host.connected}
        joinUrl={booking.joinUrl}
        locationText={booking.locationText}
        bookAgain={type?.active && host.status === "active" ? `/${host.slug}/${type.slug}` : null}
      />
    </BookingFrame>
  );
}

