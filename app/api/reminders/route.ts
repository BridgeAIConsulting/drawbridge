import { allow } from "@/lib/ratelimit";
import { sendReminders } from "@/lib/reminders";

export const maxDuration = 300;

/**
 * Vercel's timer calls this. It needs no password: it only sends reminders that are due anyway,
 * each one once, and it says nothing back.
 */
export async function POST() {
  if (await allow("reminders", 1, 60)) await sendReminders();
  return new Response(null, { status: 204 });
}
