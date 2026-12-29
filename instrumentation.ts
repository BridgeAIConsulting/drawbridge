/** Runs once when the server starts. Vercel has its own timer (see vercel.json); everywhere else the server keeps time itself. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.VERCEL || process.env.NEXT_PHASE === "phase-production-build") return;
  const { sendReminders } = await import("./lib/reminders");
  const run = () => sendReminders().catch((e) => console.error("Could not check for reminders", e));
  setInterval(run, 5 * 60_000).unref();
}
