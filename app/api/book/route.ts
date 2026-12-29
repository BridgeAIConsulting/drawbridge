import type { NextRequest } from "next/server";
import { createBooking, findOffering } from "@/lib/bookings";
import { publicMessage, UserError } from "@/lib/errors";
import { manageToken } from "@/lib/crypto";
import { allow, clientIp, perVisitor } from "@/lib/ratelimit";
import { bookingRequest, parse } from "@/lib/validate";

export async function POST(request: NextRequest) {
  try {
    const input = parse(bookingRequest, await request.json().catch(() => null));
    if (input.website) throw new UserError("Something went wrong. Please try again.");
    const offering = await findOffering(input.host, input.type);
    if (!offering) throw new UserError("This booking page isn't available.", 404);
    // Bookings send email, so cap them per visitor and, in case addresses are faked, per host.
    let ok = await allow(`book:${clientIp(request.headers)}`, perVisitor(10), 3600);
    for (const h of offering.hosts) ok = ok && (await allow(`book-host:${h.id}`, 60, 3600));
    if (!ok) throw new UserError("Too many bookings in a short time. Please try again later.", 429);
    const [host, ...others] = offering.hosts;
    const booking = await createBooking(host, offering.type, {
      ...input,
      extraGuests: [...new Set(input.extraGuests)].filter((g) => g !== input.email),
    }, others);
    return Response.json({ start: booking.startsAt, joinUrl: booking.joinUrl, locationText: booking.locationText, manage: manageToken(booking.id) });
  } catch (e) {
    const { message, status } = publicMessage(e);
    return Response.json({ error: message }, { status });
  }
}
