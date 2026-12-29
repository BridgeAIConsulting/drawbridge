import { fromZonedTime } from "date-fns-tz";
import { api, redirectUri, tokenRequest } from "./http";
import { ProviderError, type CalendarEvent, type CalendarProvider } from "./types";

const EVENTS = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
const TOKEN = "https://oauth2.googleapis.com/token";
const CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.events";
const MAIL_SCOPE = "https://www.googleapis.com/auth/gmail.send";

interface GoogleTime {
  dateTime?: string;
  date?: string;
}
interface GoogleEvent {
  id: string;
  iCalUID?: string;
  status: string;
  start?: GoogleTime;
  end?: GoogleTime;
  transparency?: string;
  hangoutLink?: string;
  attendees?: { self?: boolean; responseStatus?: string }[];
}

const parseTime = (t: GoogleTime | undefined, timeZone: string) =>
  t?.dateTime ? new Date(t.dateTime) : t?.date ? fromZonedTime(`${t.date}T00:00:00`, timeZone) : new Date(0);

function parseEvent(e: GoogleEvent, timeZone: string): CalendarEvent {
  const reply = e.attendees?.find((a) => a.self)?.responseStatus;
  const free = e.transparency === "transparent" || reply === "declined";
  const tentative = e.status === "tentative" || reply === "tentative" || reply === "needsAction";
  return {
    id: e.id,
    uid: e.iCalUID ?? null,
    start: parseTime(e.start, timeZone),
    end: parseTime(e.end, timeZone),
    show: free ? "free" : tentative ? "tentative" : "busy",
    cancelled: e.status === "cancelled",
    joinUrl: e.hangoutLink ?? null,
  };
}

const eventUrl = (id: string) => `${EVENTS}/${encodeURIComponent(id)}`;
const isGone = (e: unknown) => e instanceof ProviderError && (e.status === 404 || e.status === 410);

export const google: CalendarProvider = {
  id: "google",
  label: "Google",
  videoLabel: "Google Meet",

  authorizeUrl(config, { state, challenge, mail, forceConsent }) {
    return `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
      client_id: config.clientId,
      response_type: "code",
      redirect_uri: redirectUri("google"),
      scope: ["openid", "email", "profile", CALENDAR_SCOPE, ...(mail ? [MAIL_SCOPE] : [])].join(" "),
      state,
      code_challenge: challenge,
      code_challenge_method: "S256",
      access_type: "offline",
      include_granted_scopes: "true",
      prompt: forceConsent ? "consent" : "select_account",
    })}`;
  },
  exchangeCode: (config, code, verifier) =>
    tokenRequest(config, TOKEN, {
      grant_type: "authorization_code",
      code,
      code_verifier: verifier,
      redirect_uri: redirectUri("google"),
    }),
  refresh: (config, refreshToken) => tokenRequest(config, TOKEN, { grant_type: "refresh_token", refresh_token: refreshToken }),
  hasCalendarScope: (scopes) => scopes.includes(CALENDAR_SCOPE),
  hasMailScope: (scopes) => scopes.includes(MAIL_SCOPE),

  async identity(token) {
    const me = await api<{ sub: string; name?: string; email: string; email_verified: boolean }>(
      "Profile",
      token,
      "https://openidconnect.googleapis.com/v1/userinfo",
    );
    return { subject: me.sub, emails: me.email_verified ? [me.email.toLowerCase()] : [], name: me.name ?? me.email };
  },

  async listEvents(token, from, to, timeZone) {
    const events: CalendarEvent[] = [];
    let pageToken: string | undefined;
    do {
      const page: { items?: GoogleEvent[]; nextPageToken?: string } = await api(
        "Calendar",
        token,
        `${EVENTS}?${new URLSearchParams({
          timeMin: from.toISOString(),
          timeMax: to.toISOString(),
          singleEvents: "true",
          maxResults: "2500",
          ...(pageToken ? { pageToken } : {}),
        })}`,
      );
      events.push(...(page.items ?? []).map((e) => parseEvent(e, timeZone)));
      pageToken = page.nextPageToken;
    } while (pageToken);
    return events;
  },

  async getEvent(token, id, timeZone) {
    try {
      return parseEvent(await api<GoogleEvent>("Meeting", token, eventUrl(id)), timeZone);
    } catch (e) {
      if (isGone(e)) return null;
      throw e;
    }
  },

  async createEvent(token, event) {
    const id = event.key.replace(/-/g, "");
    const created = await api<GoogleEvent>("Create meeting", token, `${EVENTS}?conferenceDataVersion=1&sendUpdates=all`, {
      method: "POST",
      body: JSON.stringify({
        id,
        summary: event.title,
        description: event.html,
        start: { dateTime: event.start.toISOString(), timeZone: event.timeZone },
        end: { dateTime: event.end.toISOString(), timeZone: event.timeZone },
        attendees: event.attendees.map((a) => ({ email: a.email, displayName: a.name })),
        guestsCanInviteOthers: false,
        ...(event.location ? { location: event.location } : {}),
        ...(event.createVideoLink
          ? { conferenceData: { createRequest: { requestId: id, conferenceSolutionKey: { type: "hangoutsMeet" } } } }
          : {}),
      }),
    });
    return { id: created.id, uid: created.iCalUID ?? null, joinUrl: created.hangoutLink ?? null };
  },

  async moveEvent(token, id, start, end, timeZone) {
    await api("Move meeting", token, `${eventUrl(id)}?sendUpdates=all`, {
      method: "PATCH",
      body: JSON.stringify({
        start: { dateTime: start.toISOString(), timeZone },
        end: { dateTime: end.toISOString(), timeZone },
      }),
    });
  },

  // Google has no way to attach a message to a cancellation.
  async cancelEvent(token, id) {
    try {
      await api("Cancel meeting", token, `${eventUrl(id)}?sendUpdates=all`, { method: "DELETE" });
    } catch (e) {
      if (!isGone(e)) throw e;
    }
  },

  async sendMail(token, { to, subject, html }) {
    const message = [
      `To: ${to.join(", ")}`,
      `Subject: =?UTF-8?B?${Buffer.from(subject).toString("base64")}?=`,
      "MIME-Version: 1.0",
      "Content-Type: text/html; charset=UTF-8",
      "Content-Transfer-Encoding: base64",
      "",
      Buffer.from(html).toString("base64"),
    ].join("\r\n");
    await api("Send email", token, "https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
      method: "POST",
      body: JSON.stringify({ raw: Buffer.from(message).toString("base64url") }),
    });
  },
};
