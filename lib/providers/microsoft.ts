import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { findWindows } from "windows-iana";
import { api, redirectUri, tokenRequest } from "./http";
import { ProviderError, type CalendarEvent, type CalendarProvider } from "./types";

const GRAPH = "https://graph.microsoft.com/v1.0";
const BASE_SCOPES = ["offline_access", "User.Read", "Calendars.ReadWrite"];
const scopeString = (mail: boolean) => [...BASE_SCOPES, ...(mail ? ["Mail.Send"] : [])].join(" ");
const FIELDS = "id,iCalUId,start,end,isAllDay,isCancelled,showAs,responseStatus,onlineMeeting";
// Immutable ids stay the same when the meeting is moved or edited in Outlook.
const PREFER = { Prefer: 'IdType="ImmutableId", outlook.timezone="UTC"' };

interface GraphTime {
  dateTime: string;
  timeZone: string;
}
interface GraphEvent {
  id: string;
  iCalUId?: string;
  start: GraphTime;
  end: GraphTime;
  isAllDay: boolean;
  isCancelled: boolean;
  showAs: string;
  responseStatus?: { response?: string };
  onlineMeeting?: { joinUrl?: string } | null;
}

function parseTime(t: GraphTime, isAllDay: boolean, timeZone: string): Date {
  const local = t.dateTime.slice(0, 19);
  // An all-day event is a calendar date, so midnight means midnight where the host is.
  return isAllDay && local.endsWith("T00:00:00") ? fromZonedTime(local, timeZone) : new Date(`${local}Z`);
}

function parseEvent(e: GraphEvent, timeZone: string): CalendarEvent {
  const free = ["free", "workingElsewhere"].includes(e.showAs) || e.responseStatus?.response === "declined";
  return {
    id: e.id,
    uid: e.iCalUId ?? null,
    start: parseTime(e.start, e.isAllDay, timeZone),
    end: parseTime(e.end, e.isAllDay, timeZone),
    show: free ? "free" : e.showAs === "tentative" ? "tentative" : "busy",
    cancelled: e.isCancelled,
    joinUrl: e.onlineMeeting?.joinUrl ?? null,
  };
}

/** Use the host's own zone so invitations read naturally, falling back to UTC when it can't be expressed exactly. */
function graphTime(date: Date, timeZone: string): GraphTime {
  const windows = [findWindows(timeZone)].flat()[0];
  const local = formatInTimeZone(date, timeZone, "yyyy-MM-dd'T'HH:mm:ss");
  return windows && fromZonedTime(local, timeZone).getTime() === date.getTime()
    ? { dateTime: local, timeZone: windows }
    : { dateTime: date.toISOString().slice(0, 19), timeZone: "UTC" };
}

const eventUrl = (id: string) => `${GRAPH}/me/events/${encodeURIComponent(id)}`;
const login = (tenant: string | null) => `https://login.microsoftonline.com/${encodeURIComponent(tenant ?? "")}/oauth2/v2.0`;

export const microsoft: CalendarProvider = {
  id: "microsoft",
  label: "Microsoft",
  videoLabel: "Microsoft Teams",

  authorizeUrl(config, { state, challenge, mail, forceConsent }) {
    return `${login(config.tenantId)}/authorize?${new URLSearchParams({
      client_id: config.clientId,
      response_type: "code",
      redirect_uri: redirectUri("microsoft"),
      response_mode: "query",
      scope: scopeString(mail),
      state,
      code_challenge: challenge,
      code_challenge_method: "S256",
      prompt: forceConsent ? "consent" : "select_account",
    })}`;
  },
  exchangeCode: (config, code, verifier) =>
    tokenRequest(config, `${login(config.tenantId)}/token`, {
      grant_type: "authorization_code",
      code,
      code_verifier: verifier,
      redirect_uri: redirectUri("microsoft"),
    }),
  refresh: (config, refreshToken, mail) =>
    tokenRequest(config, `${login(config.tenantId)}/token`, {
      grant_type: "refresh_token",
      refresh_token: refreshToken,
      scope: scopeString(mail),
    }),
  hasCalendarScope: (scopes) => scopes.some((s) => s.toLowerCase().endsWith("calendars.readwrite")),
  hasMailScope: (scopes) => scopes.some((s) => s.toLowerCase().endsWith("mail.send")),

  async identity(token) {
    const me = await api<{ id: string; displayName: string; mail: string | null; userPrincipalName: string }>(
      "Profile",
      token,
      `${GRAPH}/me?$select=id,displayName,mail,userPrincipalName`,
    );
    const emails = [me.mail, me.userPrincipalName].filter((e): e is string => Boolean(e)).map((e) => e.toLowerCase());
    return { subject: me.id, emails, name: me.displayName };
  },

  async listEvents(token, from, to, timeZone) {
    const events: CalendarEvent[] = [];
    let url: string | undefined = `${GRAPH}/me/calendarView?${new URLSearchParams({
      startDateTime: from.toISOString(),
      endDateTime: to.toISOString(),
      $select: FIELDS,
      $top: "500",
    })}`;
    while (url) {
      const page: { value: GraphEvent[]; "@odata.nextLink"?: string } = await api("Calendar", token, url, { headers: PREFER });
      events.push(...page.value.map((e) => parseEvent(e, timeZone)));
      url = page["@odata.nextLink"];
      if (url && !url.startsWith("https://graph.microsoft.com/")) throw new Error("Unexpected calendar page address");
    }
    return events;
  },

  async getEvent(token, id, timeZone) {
    try {
      return parseEvent(await api<GraphEvent>("Meeting", token, `${eventUrl(id)}?$select=${FIELDS}`, { headers: PREFER }), timeZone);
    } catch (e) {
      if (e instanceof ProviderError && e.status === 404) return null;
      throw e;
    }
  },

  async createEvent(token, event) {
    const created = await api<GraphEvent>("Create meeting", token, `${GRAPH}/me/events`, {
      method: "POST",
      headers: PREFER,
      body: JSON.stringify({
        transactionId: event.key,
        subject: event.title,
        body: { contentType: "HTML", content: event.html },
        start: graphTime(event.start, event.timeZone),
        end: graphTime(event.end, event.timeZone),
        attendees: event.attendees.map((a) => ({ type: "required", emailAddress: { address: a.email, name: a.name ?? a.email } })),
        ...(event.location ? { location: { displayName: event.location } } : {}),
        ...(event.createVideoLink ? { isOnlineMeeting: true, onlineMeetingProvider: "teamsForBusiness" } : {}),
      }),
    });
    return { id: created.id, uid: created.iCalUId ?? null, joinUrl: created.onlineMeeting?.joinUrl ?? null };
  },

  // Only the times are sent: rewriting the body would remove the Teams join details.
  async moveEvent(token, id, start, end, timeZone) {
    await api("Move meeting", token, eventUrl(id), {
      method: "PATCH",
      headers: PREFER,
      body: JSON.stringify({ start: graphTime(start, timeZone), end: graphTime(end, timeZone) }),
    });
  },

  async cancelEvent(token, id, message) {
    try {
      await api("Cancel meeting", token, `${eventUrl(id)}/cancel`, {
        method: "POST",
        headers: PREFER,
        body: JSON.stringify({ comment: message }),
      });
    } catch (e) {
      if (!(e instanceof ProviderError && e.status === 404)) throw e;
    }
  },

  async sendMail(token, { to, subject, html, keepCopy }) {
    await api("Send email", token, `${GRAPH}/me/sendMail`, {
      method: "POST",
      body: JSON.stringify({
        message: { subject, body: { contentType: "HTML", content: html }, toRecipients: to.map((address) => ({ emailAddress: { address } })) },
        saveToSentItems: keepCopy,
      }),
    });
  },
};
