import type { Provider } from "./db/schema";

/** What's wrong with a sign-in service, in words an admin can act on. */
export function providerProblem(p: Pick<Provider, "id" | "clientId" | "lastError">): { text: string; link?: { href: string; label: string } } | null {
  if (!p.lastError) return null;
  if (p.lastError === "calendar_off") {
    // Google client IDs start with the number of the project they belong to.
    const project = /^(\d+)-/.exec(p.clientId)?.[1];
    return {
      text: "The Google Calendar API is turned off in your Google Cloud project, so nobody can book. Turn it on, wait a few minutes, then reload this page.",
      link: { href: `https://console.cloud.google.com/apis/library/calendar-json.googleapis.com${project ? `?project=${project}` : ""}`, label: "Open the Google Calendar API" },
    };
  }
  const name = p.id === "google" ? "Google" : "Microsoft";
  return { text: `${name} is rejecting this site's client secret, so bookings are failing. It has probably expired. Create a new one and save it in Company.` };
}
