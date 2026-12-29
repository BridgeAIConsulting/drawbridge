import { ActionForm, type ActionResult } from "./ActionForm";
import type { User } from "@/lib/db/schema";
import { withBase } from "@/lib/base";

/** Turns on something that sends email as the person. Asks Microsoft or Google for permission only if they haven't given it yet. */
export function TurnOnMail({ user, kind, label, action }: { user: User; kind: "bookings" | "reminders"; label: string; action: () => Promise<ActionResult> }) {
  if (user.mailEnabled || user.remindersEnabled) return <ActionForm action={action} submit={label} plain />;
  return user.provider && <a className="btn-plain" href={withBase(`/api/auth/${user.provider}/start?mail=${kind}&consent=1`)}>{label}</a>;
}
