# Working on Drawbridge

- This Next.js version differs from older ones. Read the guide in `node_modules/next/dist/docs/` before using an API.
- This repo is public. Never commit a real company's name, settings, people or data. Use Northwind and `example.com`.
- `lib/` holds the scheduling logic. Microsoft and Google code stays in `lib/providers/`, behind `CalendarProvider`.
- Anyone can call a server action or API route directly, so each one checks permissions itself (`requireUser`).
- After changing `lib/db/schema.ts`, run `npm run db:generate -- --name what-changed` and commit the result.
- Before committing: `npm run typecheck && npm test && npm run build`.
