# Drawbridge

**Your own booking page, on your own website, connected to your team's real calendars.**

Drawbridge is an open-source alternative to paid scheduling tools, for companies on Microsoft 365 or Google Workspace. Send someone `yourcompany.com/meet-with/tim`, they pick a time that's really free, and the invitation lands in both calendars.

![A booking page with a calendar and available times](docs/images/booking-page.png)

## Why we built it

Booking a meeting is simple: find a time that works and send an invitation. Yet the usual choice is between emailing back and forth and paying a monthly fee per person for a service that holds your clients' details and has access to your team's calendars.

At [Bridge AI Consulting](https://github.com/BridgeAIConsulting) we built a scheduler for our own team instead. Other companies need the same thing, and nobody should have to start from scratch, so we made Drawbridge: a version any company can set up, brand and change for free.

## Why use it

- **Your clients' details stay with you.** You run it, in your own hosting account with your own database. Bookings don't pass through us.
- **It looks like your company.** Your name, logo, color and web address, with no "powered by" badge.
- **No fee per person.** Add the whole team. You only pay for hosting.
- **Book several people at once.** `/tim+ann` only offers times when both are free, even if one uses Outlook and the other Google.
- **Ask what you need to know.** Add your own questions to each type of meeting, and see the answers before the call.
- **See what brings people in.** Tag a link for LinkedIn or your email signature, and Drawbridge counts the bookings from each.
- **Fewer no-shows.** Guests get an email reminder from the host's own address, with the link to join, reschedule or cancel.
- **No double bookings.** Drawbridge checks the calendar again at the moment someone books.
- **Your calendar stays in charge.** Move or delete a meeting in Outlook or Google and Drawbridge follows, so there's no second system to keep up to date.
- **It's yours to change.** The code is MIT licensed, so you can adapt it to how your company works.

**It's a good fit if** your company uses Microsoft 365 or Google Workspace, and someone can spend a little time on setup. **It isn't yet if** you use a personal Gmail or Outlook.com account, or need repeating meetings or payments.

## What you get

**For the people booking:** times in their own time zone, a choice of Teams or Google Meet, the host's own video link, phone or in person, and a private link to reschedule or cancel. They don't need an account.

**For your team:** a personal booking page, their own hours and meeting types, and a list of meetings with notes, history and no-shows. Managers can see everyone's meetings, and admins control the settings.

![The staff page listing upcoming meetings](docs/images/meetings.png)

**Not built yet:** repeating meetings, links that pick whoever is free, and managing meetings from Claude.

## Set it up

### 1. Deploy

**Vercel**

1. [Fork this repository](https://github.com/BridgeAIConsulting/drawbridge/fork) on GitHub. Your copy stays linked to this one, so you can get updates with one click.
2. In Vercel, [create a new project](https://vercel.com/new) and choose **Import** next to your fork.
3. Fill in the **New Project** screen:

   | Field | What to enter |
   |---|---|
   | Vercel Team | Your company's team. Vercel's free Hobby plan is for personal, non-commercial use, so a company needs Pro. |
   | Project Name | Anything you like. It becomes your first web address, and you can add your own domain later. |
   | Root Directory, Application Preset, Build and Output Settings | Leave as they are |
   | Environment Variables: **Key** | `APP_SECRET` |
   | Environment Variables: **Value** | A random password of at least 32 characters. A password manager can make one. |
   | Environment Variables: **Environments** and the lock | Leave as they are |

   **Save a copy of `APP_SECRET` in your password manager.** Vercel won't show it to you again, and you need it to finish setup.

4. Choose **Deploy**. The site won't work yet, because it has no database.
5. In the project, open **Storage**, create a **Neon** Postgres database and connect it to the project. This adds `DATABASE_URL` for you. Leave extras such as **Managed Better Auth** and **Realtime** off, because Drawbridge doesn't use them, and leave any custom prefix empty.
6. Open **Deployments**, choose the latest one and select **Redeploy**. Then open your site to carry on.

If you miss something, your site tells you what's left to add.

A fork of a public repository is always public. That's fine, because your secrets and data are never stored in it.

**Docker**

Get the code:

```bash
git clone https://github.com/BridgeAIConsulting/drawbridge.git
```

In the `drawbridge` folder, put `APP_SECRET`, `APP_URL` and `POSTGRES_PASSWORD` (letters and numbers only) in a file called `.env`, then:

```bash
docker compose up -d
```

Put it behind a reverse proxy that handles HTTPS and sets the `X-Real-IP` header to the visitor's address. The limits on repeat bookings rely on that header.

### 2. Connect Microsoft, Google or both

Open your site. It walks you through registering the app and shows the exact address to paste. You'll probably need someone who can manage Microsoft Entra or Google Cloud for your company.

| | Microsoft 365 | Google Workspace |
|---|---|---|
| Who can sign in | Your organization only | Your organization only (choose "Internal") |
| Permissions | Read your profile, read and change your calendar | Read your profile, see and change your calendar events |
| Only if a host turns on reminders or booking emails | Send email as you | Send email as you |

Each person gives access to their own calendar only. Personal Gmail and Outlook.com accounts aren't supported.

### 3. Sign in and invite your team

The person who does the setup becomes the admin. Add your colleagues under **People** and send them the sign-in link. Then open your own booking page and book a test meeting.

### 4. Use your own web address

See [Use your own domain](docs/domain.md) for `meet.example.com` or `example.com/meet-with`. Do this before you share links, because changing the address breaks the old ones.

## Links

| Link | What it does |
|---|---|
| `/tim` | Tim's booking page |
| `/tim/30-minutes` | One of Tim's meeting types |
| `/tim+ann` | Tim and Ann together, up to 6 people |
| `/tim?source=linkedin` | Any link with a source added, which is saved with the booking |

Links come from the first part of each person's email address, so `tim@example.com` gets `/tim` and `tim.d@example.com` gets `/tim.d`. People can change theirs under **My booking page**, which also makes group links.

The source is only shown to staff. It counts people who book, not everyone who clicks. No cookies are used, so someone who comes back later through a plain link has no source.

For a group link:

- The first person sends the invitation, and it comes with their video link and address.
- Everyone needs to be signed in to Drawbridge and to offer the same meeting type.
- Times have to fit everyone's calendar and working hours.
- Rescheduling checks everyone again.

## Settings

| Variable | Needed | What it is |
|---|---|---|
| `DATABASE_URL` | Yes | Postgres connection string |
| `APP_SECRET` | Yes | At least 32 random characters (`openssl rand -base64 32`). Encrypts calendar access and unlocks `/setup`. If you change it, everyone has to reconnect, the Microsoft and Google secrets have to be entered again, and links in old invitations stop working. |
| `APP_URL` | Except on Vercel | Your site's public address, such as `https://meet.example.com`. It can include a path, such as `https://example.com/meet-with`. On Vercel, set it when you add your own domain. Build again after changing it. |

If you change the address, [update the redirect address](docs/domain.md#update-microsoft-and-google) in Microsoft Entra or Google Cloud too.

**Locked out?** This usually means the client secret expired. Go to `/setup`, enter `APP_SECRET` and save a new one.

## Reminders

Admins choose up to two reminders for each meeting type, from an hour to a week before. The default is one day before.

- They're sent from the host's own Outlook or Gmail, so each host has to allow it once. **People** shows who hasn't.
- Just before sending, Drawbridge checks the host's calendar, so guests aren't reminded about a meeting that has been cancelled or moved.
- If someone books or moves a meeting after a reminder was due, that one is skipped.
- With Docker, reminders go out within about 5 minutes of the time you choose. On Vercel it can be up to 30 minutes on the free plan and about 15 on paid plans.

## Updating

You choose when to update. Your settings, bookings and calendar connections are kept, and the database is brought up to date for you.

**On Vercel:** open your fork on GitHub and choose **Sync fork**, then **Update branch**. Vercel redeploys by itself.

**With Docker:** back up your database, then run this in the `drawbridge` folder:

```bash
git pull && docker compose up -d --build
```

To hear about new versions, choose **Watch → Custom → Releases** on [this repository](https://github.com/BridgeAIConsulting/drawbridge). Update soon after any release that mentions security.

If you've changed the code, GitHub may ask you to sort out conflicts first. Your name, logo, colors, questions and meeting types aren't in the code, so they never cause any.

## Good to know

- Everyone on an invitation can see the guest's answers and the reschedule and cancel link, including anyone it's forwarded to. Don't ask for anything sensitive.
- Removing someone deletes their calendar access from Drawbridge. Meetings already in their calendar stay there.
- Booking details are kept until you delete them from the database.

## Develop

You need Node 20.9 or later and Postgres.

```bash
cp .env.example .env
```

```bash
npm install && node --env-file=.env scripts/migrate.mjs && npm run dev
```

```bash
npm test
```

To support another calendar service, implement `CalendarProvider` in `lib/providers/types.ts`.

## License

[MIT](LICENSE)
