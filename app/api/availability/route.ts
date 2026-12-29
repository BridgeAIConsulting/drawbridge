import type { NextRequest } from "next/server";
import { findOffering, freeSlots, isBookable, loadBooking } from "@/lib/bookings";
import { readManageToken } from "@/lib/crypto";
import { publicMessage, UserError } from "@/lib/errors";
import { allow, clientIp } from "@/lib/ratelimit";

export async function GET(request: NextRequest) {
  try {
    if (!(await allow(`availability:${clientIp(request.headers)}`, 120, 60))) throw new UserError("Too many requests. Please wait a minute.", 429);
    const query = request.nextUrl.searchParams;
    const manage = query.get("manage");
    let slots: Date[];
    if (manage) {
      const id = readManageToken(manage);
      const loaded = id ? await loadBooking(id) : null;
      if (!loaded?.type || loaded.booking.status !== "confirmed") throw new UserError("This meeting can't be rescheduled.", 404);
      slots = await freeSlots(loaded.host, loaded.type, { exclude: loaded.booking });
    } else {
      const offering = await findOffering(query.get("host") ?? "", query.get("type") ?? "");
      if (!offering || !isBookable(offering.host)) throw new UserError("This booking page isn't available.", 404);
      slots = await freeSlots(offering.host, offering.type);
    }
    return Response.json({ slots }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    const { message, status } = publicMessage(e);
    return Response.json({ error: message }, { status });
  }
}
