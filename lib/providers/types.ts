import type { Provider, ProviderId } from "../db/schema";

export interface CalendarEvent {
  id: string;
  /** Shared by every attendee's copy of the event. */
  uid: string | null;
  start: Date;
  end: Date;
  /** free events never block a time; tentative ones depend on the host's setting. */
  show: "free" | "tentative" | "busy";
  cancelled: boolean;
  joinUrl: string | null;
}

export type CreatedEvent = Pick<CalendarEvent, "id" | "uid" | "joinUrl">;

export interface NewEvent {
  /** Our booking id. Sent along so a retried request can't create a second event. */
  key: string;
  title: string;
  html: string;
  start: Date;
  end: Date;
  timeZone: string;
  attendees: { email: string; name?: string }[];
  location: string | null;
  createVideoLink: boolean;
}

export interface Mail {
  to: string[];
  subject: string;
  html: string;
  /** Keep it in the sender's Sent folder. Gmail always does. */
  keepCopy: boolean;
}

export interface Identity {
  subject: string;
  emails: string[];
  name: string;
}

export interface Tokens {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: Date;
  scopes: string[];
}

/** Everything Drawbridge needs from a calendar service. Add a service by implementing this. */
export interface CalendarProvider {
  id: ProviderId;
  label: string;
  videoLabel: string;
  authorizeUrl(config: Provider, opts: { state: string; challenge: string; mail: boolean; forceConsent: boolean }): string;
  exchangeCode(config: Provider, code: string, verifier: string): Promise<Tokens>;
  refresh(config: Provider, refreshToken: string, mail: boolean): Promise<Tokens>;
  hasCalendarScope(scopes: string[]): boolean;
  hasMailScope(scopes: string[]): boolean;
  identity(accessToken: string): Promise<Identity>;
  listEvents(accessToken: string, from: Date, to: Date, timeZone: string): Promise<CalendarEvent[]>;
  /** null when the event no longer exists. */
  getEvent(accessToken: string, id: string, timeZone: string): Promise<CalendarEvent | null>;
  createEvent(accessToken: string, event: NewEvent): Promise<CreatedEvent>;
  moveEvent(accessToken: string, id: string, start: Date, end: Date, timeZone: string): Promise<void>;
  cancelEvent(accessToken: string, id: string, message: string): Promise<void>;
  sendMail(accessToken: string, mail: Mail): Promise<void>;
}

export class ProviderError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
  ) {
    super(message);
  }
}
