# Drawbridge

Open-source scheduling for Microsoft 365 and Google Workspace. Give people a link, and they book a time that's really free on your calendar.

You run your own copy, so your clients' details and your team's calendar access stay with you.

> **Early version.** It has been tested against simulated Microsoft and Google services, but not yet used by a real team. Try it with a test account first.

## What it does

- **Booking pages** in your company's name, logo and color, for each person on your team
- **Group links** such as `/ann+bo`, which only offer times when everyone is free
- **Live availability** from Outlook or Google Calendar, checked again at the moment of booking so nobody is double-booked
- **Real calendar invitations** with a Teams or Google Meet link, the host's own video link, a phone call or an address
- **Rescheduling and cancelling** from a private link in the invitation
- **Changes made in the calendar count too**: move or delete a meeting in Outlook or Google and Drawbridge follows
- **A meetings page for staff**, with history, no-shows and three roles (member, manager, admin)

Not built yet: automatic reminders, repeating meetings, links that pick whoever is free, and managing meetings from Claude.

## Set it up

### 1. Deploy

**Vercel**

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FBridgeAIConsulting%2Fdrawbridge&project-name=drawbridge&repository-name=drawbridge&env=APP_SECRET&envDescription=At+least+32+random+characters.+Run%3A+openssl+rand+-base64+32.+Keep+a+copy%2C+you+need+it+to+finish+setup.&envLink=https%3A%2F%2Fgithub.com%2FBridgeAIConsulting%2Fdrawbridge%23settings&stores=%5B%7B%22type%22%3A%22integration%22%2C%22integrationSlug%22%3A%22neon%22%2C%22productSlug%22%3A%22neon%22%2C%22protocol%22%3A%22storage%22%7D%5D)

This creates a Postgres database for you and asks for one setting, `APP_SECRET`.

**Docker**

Put `APP_SECRET`, `APP_URL` and `POSTGRES_PASSWORD` (letters and numbers only) in a file called `.env`, then:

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
| Only if a host turns on booking emails | Send email as you | Send email as you |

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

Links come from the first part of each person's email address, so `tim@example.com` gets `/tim` and `tim.d@example.com` gets `/tim.d`. People can change theirs under **My booking page**, which also makes group links.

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

## Good to know

- Everyone on an invitation can see its reschedule and cancel link, including anyone it's forwarded to.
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
