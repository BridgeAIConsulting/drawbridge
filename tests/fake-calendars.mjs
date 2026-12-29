// Stand-ins for Microsoft Graph and Google Calendar that keep events in memory.
// They answer fetch() calls the way the real services do, so tests cover our actual requests.
import { randomUUID } from "node:crypto";

const rawMail = (init) => JSON.parse(init.body).raw;

export function createFakes() {
  const state = {
    events: new Map(), // id -> { start, end, show, cancelled, body, attendees }
    /** email -> access token. People listed here have their own calendar and get a copy of invitations. */
    accounts: {},
    /** Pretend the person unticked the email permission. */
    denyMail: false,
    /** Pretend the Calendar API was never turned on in Google Cloud. */
    calendarOff: false,
    mail: [],
    calls: [],
    /** Set to a function (call) => Response | undefined to force failures. */
    intercept: null,
    profiles: {
      microsoft: { id: "ms-1", displayName: "Morgan Lee", mail: "morgan@example.com", userPrincipalName: "morgan@example.com" },
      google: { sub: "g-1", name: "Robin Diaz", email: "robin@example.com", email_verified: true },
    },
    addBusy(start, end, show = "busy", owner = undefined) {
      const id = randomUUID();
      state.events.set(id, { id, start: new Date(start), end: new Date(end), show, cancelled: false, uid: id, owner });
      return id;
    },
  };
  const json = (data, status = 200) => new Response(data === null ? null : JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
  const error = (status, code) => json({ error: { code, message: code } }, status);
  const separate = (token) => Object.values(state.accounts).includes(token);
  const canSee = (e, token) => !e.owner || !separate(token) || e.owner === token;
  /** Everyone invited who has an account gets their own copy, with its own id but the same uid. */
  const deliver = (e, emails) => {
    for (const email of emails) {
      const owner = state.accounts[email];
      if (owner && owner !== e.owner) state.events.set(`copy-${e.id}-${owner}`, { ...e, id: `copy-${e.id}-${owner}`, key: undefined, copy: true, owner, show: "tentative" });
    }
  };
  const copies = (e) => [...state.events.values()].filter((c) => c.copy && c.uid === e.uid);
  const move = (e, start, end) => { for (const c of [e, ...copies(e)]) Object.assign(c, { start, end }); };
  const drop = (e) => { for (const c of copies(e)) state.events.delete(c.id); };
  const inRange = (from, to, token) => [...state.events.values()].filter((e) => canSee(e, token) && e.start < new Date(to) && e.end > new Date(from));

  const WINDOWS = { "Eastern Standard Time": "America/New_York" };
  const fromGraph = (t) => {
    if (t.timeZone === "UTC") return new Date(`${t.dateTime}Z`);
    const zone = WINDOWS[t.timeZone];
    if (!zone) throw new Error(`Unknown Windows zone ${t.timeZone}`);
    const guess = new Date(`${t.dateTime}Z`);
    const shown = new Date(`${new Intl.DateTimeFormat("sv-SE", { timeZone: zone, dateStyle: "short", timeStyle: "medium" }).format(guess).replace(" ", "T")}Z`);
    return new Date(guess.getTime() * 2 - shown.getTime());
  };
  const toGraph = (e) => ({
    id: e.id, iCalUId: e.uid, isAllDay: false, isCancelled: e.cancelled, showAs: e.show, responseStatus: { response: "organizer" },
    start: { dateTime: `${e.start.toISOString().slice(0, 19)}.0000000`, timeZone: "UTC" },
    end: { dateTime: `${e.end.toISOString().slice(0, 19)}.0000000`, timeZone: "UTC" },
    onlineMeeting: e.video ? { joinUrl: "https://teams.example/join" } : null,
  });
  const toGoogle = (e) => ({
    id: e.id, iCalUID: e.uid, status: e.cancelled ? "cancelled" : e.show === "tentative" ? "tentative" : "confirmed",
    transparency: e.show === "free" ? "transparent" : undefined,
    start: { dateTime: e.start.toISOString() }, end: { dateTime: e.end.toISOString() },
    hangoutLink: e.video ? "https://meet.example/join" : undefined,
  });

  async function fakeFetch(input, init = {}) {
    const url = new URL(typeof input === "string" ? input : input.url);
    const method = init.method ?? "GET";
    const isToken = url.pathname.endsWith("/token");
    const body = isToken ? Object.fromEntries(new URLSearchParams(init.body)) : init.body ? JSON.parse(init.body) : null;
    const call = { host: url.host, path: decodeURIComponent(url.pathname), query: url.searchParams, method, body, headers: init.headers ?? {} };
    state.calls.push(call);
    const token = (init.headers?.Authorization ?? "").replace("Bearer ", "");
    const forced = await state.intercept?.(call);
    if (forced) return forced;

    if (url.host === "login.microsoftonline.com") {
      return json({ access_token: "ms-token", refresh_token: "ms-refresh", expires_in: 3600, scope: body.scope ?? `User.Read Calendars.ReadWrite${body.code === "with-refresh" ? " Mail.Send" : ""}` });
    }
    if (url.host === "oauth2.googleapis.com") {
      return json({ access_token: "g-token", expires_in: 3600, scope: `openid https://www.googleapis.com/auth/calendar.events${body.code === "with-refresh" && !state.denyMail ? " https://www.googleapis.com/auth/gmail.send" : ""}`, ...(body.code === "with-refresh" ? { refresh_token: "g-refresh" } : {}) });
    }
    if (url.host === "openidconnect.googleapis.com") return json(state.profiles.google);
    if (url.host === "graph.microsoft.com") {
      const path = call.path.replace("/v1.0/me", "");
      if (path === "") return json(state.profiles.microsoft);
      if (path === "/calendarView") return json({ value: inRange(url.searchParams.get("startDateTime"), url.searchParams.get("endDateTime"), token).map(toGraph) });
      if (path === "/sendMail") return state.mail.push({ ...body.message, to: body.message.toRecipients.map((r) => r.emailAddress.address) }), json(null, 202);
      if (path === "/events" && method === "POST") {
        const again = [...state.events.values()].find((e) => e.key === body.transactionId);
        if (again) return json(toGraph(again), 201);
        const e = { id: randomUUID(), key: body.transactionId, start: fromGraph(body.start), end: fromGraph(body.end), show: "busy", cancelled: false, video: body.isOnlineMeeting, body, attendees: body.attendees, uid: randomUUID(), owner: token };
        state.events.set(e.id, e);
        deliver(e, body.attendees.map((a) => a.emailAddress.address));
        return json(toGraph(e), 201);
      }
      const [, , id, verb] = path.split("/");
      const e = state.events.get(id);
      if (!e) return error(404, "ErrorItemNotFound");
      if (verb === "cancel") return drop(e), state.events.delete(id), json(null, 202);
      if (method === "PATCH") move(e, fromGraph(body.start), fromGraph(body.end));
      return json(toGraph(e));
    }
    if (url.host === "www.googleapis.com") {
      if (state.calendarOff) return json({ error: { code: 403, message: "Google Calendar API has not been used in project 123 before or it is disabled.", errors: [{ domain: "usageLimits", reason: "accessNotConfigured" }], status: "PERMISSION_DENIED", details: [{ reason: "SERVICE_DISABLED" }] } }, 403);
      const id = call.path.split("/events")[1].slice(1);
      if (!id && method === "GET") return json({ items: inRange(url.searchParams.get("timeMin"), url.searchParams.get("timeMax"), token).map(toGoogle) });
      if (!id) {
        if (state.events.has(body.id)) return error(409, "duplicate");
        const e = { id: body.id, start: new Date(body.start.dateTime), end: new Date(body.end.dateTime), show: "busy", cancelled: false, video: Boolean(body.conferenceData), body, attendees: body.attendees, uid: `${body.id}@google.com`, owner: token };
        state.events.set(e.id, e);
        deliver(e, body.attendees.map((a) => a.email));
        return json(toGoogle(e));
      }
      const e = state.events.get(id);
      if (!e) return error(404, "notFound");
      if (method === "DELETE") {
        if (e.cancelled) return error(410, "deleted");
        drop(e);
        e.cancelled = true;
        return new Response(null, { status: 204 });
      }
      if (method === "PATCH") move(e, new Date(body.start.dateTime), new Date(body.end.dateTime));
      return json(toGoogle(e));
    }
    if (url.host === "gmail.googleapis.com") {
      const [head, ...body] = Buffer.from(rawMail(init), "base64url").toString().split("\r\n\r\n");
      const subject = /^Subject: (.*)$/m.exec(head)[1].trim().replace(/=\?UTF-8\?B\?(.*?)\?=\s*/gi, (_, b) => Buffer.from(b, "base64").toString());
      const text = /base64/i.test(head) ? Buffer.from(body.join(""), "base64").toString() : body.join("\r\n\r\n");
      state.mail.push({ subject, body: { content: text }, head, to: /^To: (.*)$/m.exec(head)[1].trim().split(", ") });
      return json({ id: "sent" });
    }
    throw new Error(`Unexpected request to ${url.host}`);
  }
  return { state, fetch: fakeFetch };
}
