import type { NextRequest } from "next/server";
import { z } from "zod";
import { cancelBooking, loadBooking, rescheduleBooking } from "@/lib/bookings";
import { readManageToken } from "@/lib/crypto";
import { publicMessage, UserError } from "@/lib/errors";
import { allow, clientIp, perVisitor } from "@/lib/ratelimit";
import { atLeast, currentUser } from "@/lib/session";
import { optional, parse } from "@/lib/validate";

const body = z.discriminatedUnion("action", [
  z.object({ token: z.string().max(200), action: z.literal("cancel"), message: optional(500) }),
  z.object({ token: z.string().max(200), action: z.literal("reschedule"), start: z.iso.datetime().transform((s) => new Date(s)) }),
]);

/** Guests change their own meeting here, using the private link in their invitation. */
export async function POST(request: NextRequest) {
  try {
    if (!(await allow(`manage:${clientIp(request.headers)}`, perVisitor(30), 3600))) throw new UserError("Too many changes. Please try again later.", 429);
    const input = parse(body, await request.json().catch(() => null));
    const id = readManageToken(input.token);
    const loaded = id ? await loadBooking(id) : null;
    if (!loaded) throw new UserError("We couldn't find that meeting.", 404);
    // Staff use the same page from their meetings list, so record who really made the change.
    const staff = await currentUser();
    const actor = staff && ([loaded.host, ...loaded.coHosts].some((h) => h.id === staff.id) || atLeast(staff, "manager")) ? staff.name : loaded.booking.guestName;
    const booking =
      input.action === "cancel"
        ? await cancelBooking(loaded.booking.id, actor, input.message ?? "")
        : await rescheduleBooking(loaded.booking.id, input.start, actor);
    return Response.json({ start: booking.startsAt, status: booking.status });
  } catch (e) {
    const { message, status } = publicMessage(e);
    return Response.json({ error: message }, { status });
  }
}
