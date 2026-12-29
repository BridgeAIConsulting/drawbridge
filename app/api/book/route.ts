import type { NextRequest } from "next/server";
import { createBooking, findOffering } from "@/lib/bookings";
import { publicMessage, UserError } from "@/lib/errors";
import { manageToken } from "@/lib/crypto";
import { allow, clientIp } from "@/lib/ratelimit";
import { bookingRequest, parse } from "@/lib/validate";

export async function POST(request: NextRequest) {
  try {
    const input = parse(bookingRequest, await request.json().catch(() => null));
    if (input.website) throw new UserError("Something went wrong. Please try again.");
    const offering = await findOffering(input.host, input.type);
    if (!offering) throw new UserError("This booking page isn't available.", 404);
    // Bookings send email, so cap them per visitor and, in case addresses are faked, per host.
    const ok =
      (await allow(`book:${clientIp(request.headers)}`, 10, 3600)) && (await allow(`book-host:${offering.host.id}`, 60, 3600));
    if (!ok) throw new UserError("Too many bookings in a short time. Please try again later.", 429);
    const booking = await createBooking(offering.host, offering.type, {
      ...input,
      extraGuests: [...new Set(input.extraGuests)].filter((g) => g !== input.email),
    });
    return Response.json({ start: booking.startsAt, joinUrl: booking.joinUrl, locationText: booking.locationText, manage: manageToken(booking.id) });
  } catch (e) {
    const { message, status } = publicMessage(e);
    return Response.json({ error: message }, { status });
  }
}
