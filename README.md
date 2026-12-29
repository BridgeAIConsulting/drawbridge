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

These steps use Vercel. To run Drawbridge on your own server, follow [Docker](#docker) instead, then carry on from step 5.

You'll need:

- A GitHub account and a Vercel account
- Someone who can change your domain's DNS records
- Someone who can manage Google Cloud or Microsoft Entra for your company

Do the steps in order. Google and Microsoft need to know your web address, so setting it first means you only connect them once.

### 1. Fork this repository

[Fork it on GitHub](https://github.com/BridgeAIConsulting/drawbridge/fork). Your copy stays linked to this one, so you can [get updates](#updating) with one click.

A fork of a public repository is always public. That's fine, because your secrets and data are never stored in it.

### 2. Import it into Vercel and deploy

1. In Vercel, [create a new project](https://vercel.com/new) and choose **Import** next to your fork.
2. Under **Vercel Team**, choose your company's team. Vercel's free Hobby plan is for personal, non-commercial use, so a company needs Pro.
3. Leave everything else as it is, including **Environment Variables**, and choose **Deploy**.

When it's done, open the site. It says what's left to add, which is the next step.

### 3. Add the database and `APP_SECRET`

1. In your Vercel project, open **Storage** and create a **Neon** Postgres database. Leave extras such as **Managed Better Auth** and **Realtime** off, because Drawbridge doesn't use them.
2. Connect it to your project for **Production**. Leave the database branch boxes unticked and the connection name empty. This adds `DATABASE_URL` for you.
3. Open **Settings → Environment Variables** and add `APP_SECRET`. Your site shows a random value you can use, or make your own with at least 32 characters.
4. **Save a copy of `APP_SECRET` in your password manager.** Vercel may not show it again, and you need it in step 5. Anyone who has it can get into setup, so don't send it by chat or email.
5. Open **Deployments**, choose the latest one and select **Redeploy**.

Your site now opens on **Set up Drawbridge**. Leave that page for now and set your web address first.

### 4. Add your own web address

This is for an address like `meet.example.com`. For `example.com/meet-with`, follow [Use your own domain](docs/domain.md#option-b-a-path-on-your-website) instead, then carry on from step 5.

1. In your Vercel project, open **Settings → Domains** and add `meet.example.com`.
2. Vercel shows you a DNS record. Create it wherever your domain is managed, then wait until Vercel says the domain is set up. This can take a while.
3. In **Settings → Environment Variables**, add `APP_URL` with the value `https://meet.example.com`.
4. **Redeploy** as before. New settings only take effect after a redeploy.

From now on, use the new address and not the `vercel.app` one, or sign-in won't work.

Only trying it out? You can skip this step and use the `vercel.app` address. If you add your own later, you'll also have to [update Google or Microsoft](docs/domain.md#update-google-or-microsoft), and links you've already shared will still point to the old address.

### 5. Connect Google or Microsoft

Open your site at its new address and enter `APP_SECRET`. Then open the service your company uses, or do both. The page lists each step and shows the exact redirect address to paste. Check that it starts with your own web address before you copy it.

| | Google Workspace | Microsoft 365 |
|---|---|---|
| Where | Google Cloud | Microsoft Entra |
| Who can sign in | Your organization only: choose **Internal** | Your organization only: choose **this organizational directory only** |
| Turn on or allow | Google Calendar API | User.Read, offline_access and Calendars.ReadWrite, then **Grant admin consent** |
| Also, for reminders or booking emails | Gmail API | Mail.Send |
| What to copy back | Client ID and client secret | Tenant ID, client ID and the client secret's **Value** |

Each person gives access to their own calendar only. Personal Gmail and Outlook.com accounts aren't supported.

### 6. Sign in and make a test booking

1. On the same page, sign in with your work account and allow calendar access. You're now the admin. Drawbridge checks that it can read your calendar, and tells you what to turn on if it can't.
2. Under **Company**, add your name, logo and color.
3. Under **My booking page**, check your time zone and hours, then save. Hours start as Monday to Friday, 9 to 5. Use **+** to add another time to a day, for example to leave a lunch break.
4. Open your booking link in a private window and book a meeting using a different email address, such as a personal one.
5. Check that it's in your calendar and that the invitation arrived, then cancel it with the link in the invitation.

If you don't see a time you expected, your calendar may be busy then. New meeting types also need 12 hours' notice, which you can change under **Meeting types**.

### 7. Invite your team and share your link

1. Under **People**, add each colleague with their work email, then send them the sign-in link shown there. Drawbridge doesn't email them.
2. Ask them to check their time zone and hours too.
3. Copy your links from **My booking page** and share them.

### Docker

This replaces steps 1 to 4. Get the code:

```bash
git clone https://github.com/BridgeAIConsulting/drawbridge.git
```

In the `drawbridge` folder, create a file called `.env` with:

| Variable | What to enter |
|---|---|
| `APP_SECRET` | At least 32 random characters. Keep a copy, because you need it in step 5. |
| `APP_URL` | Your final web address, such as `https://meet.example.com` |
| `POSTGRES_PASSWORD` | A password of letters and numbers only |

Then start it:

```bash
docker compose up -d
```

Point your domain at the server, and put Drawbridge behind a reverse proxy that handles HTTPS and sets the `X-Real-IP` header to the visitor's address. The limits on repeat bookings rely on that header.

## Links

| Link | What it does |
|---|---|
| `/tim` | Tim's booking page |
| `/tim/30-minutes` | One of Tim's meeting types |
| `/tim+ann` | Tim and Ann together, up to 6 people |
| `/tim?source=linkedin` | Any link with a source added, which is saved with the booking |

Links come from the first part of each person's email address, so `tim@example.com` gets `/tim` and `tim.d@example.com` gets `/tim.d`. People can change theirs under **My booking page**, which also makes group links. Admins can change the last part, such as `30-minutes`, under **Meeting types**. Old links stop working when you change them.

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
| `APP_URL` | Except on Vercel | Your site's public address, such as `https://meet.example.com`. It can include a path, such as `https://example.com/meet-with`. On Vercel, set it in step 4. Redeploy or build again after changing it. |

If you change the address later, [update Google or Microsoft](docs/domain.md#update-google-or-microsoft) too.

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
