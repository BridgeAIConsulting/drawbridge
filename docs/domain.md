# Use your own domain

There are two ways to put Drawbridge on your own web address.

| | `meet.example.com` | `example.com/meet-with` |
|---|---|---|
| What you need | Access to your domain's DNS | A website that can forward a path to another server |
| Best for | Most companies | Companies that want links on their main address |

Some website builders can't forward a path. If yours can't, use a subdomain.

## Option A: a subdomain

**On Vercel**

1. In your Drawbridge project, open **Settings → Domains** and add `meet.example.com`.
2. Add the DNS record Vercel shows you, wherever your domain is managed.
3. In **Settings → Environment Variables**, set `APP_URL` to `https://meet.example.com`.
4. Redeploy, then [update Microsoft and Google](#update-microsoft-and-google).

**With Docker**

1. Point `meet.example.com` at your server.
2. Set `APP_URL=https://meet.example.com` in `.env`.
3. Run `docker compose up -d --build`, then [update Microsoft and Google](#update-microsoft-and-google).

## Option B: a path on your website

Use any path you like. These steps use `/meet-with`.

### 1. Tell Drawbridge its address

Set `APP_URL` to the full public address, `https://example.com/meet-with`. Then redeploy on Vercel, or run `docker compose up -d --build`. The path is built in, so a restart isn't enough.

### 2. Forward the path from your website

Replace `your-drawbridge.vercel.app` with the address Drawbridge runs at. Keep `/meet-with` on both sides.

**Website built with Next.js** (`next.config.js`)

```js
async rewrites() {
  return [
    { source: "/meet-with", destination: "https://your-drawbridge.vercel.app/meet-with" },
    { source: "/meet-with/:path*", destination: "https://your-drawbridge.vercel.app/meet-with/:path*" },
  ];
}
```

**Any other website on Vercel** (`vercel.json`)

```json
{
  "rewrites": [
    { "source": "/meet-with", "destination": "https://your-drawbridge.vercel.app/meet-with" },
    { "source": "/meet-with/:path*", "destination": "https://your-drawbridge.vercel.app/meet-with/:path*" }
  ]
}
```

**Nginx**, with Drawbridge on the same server

```nginx
location /meet-with {
  proxy_pass http://127.0.0.1:3000;
  proxy_set_header Host $host;
  proxy_set_header X-Forwarded-Host $host;
  proxy_set_header X-Real-IP $remote_addr;
}
```

## Update Microsoft and Google

Both only send people back to addresses you've listed, so sign-in stops working until you add the new one. Do this for either option.

| Service | Where | Address to add |
|---|---|---|
| Microsoft | Entra admin center → App registrations → your app → Authentication | `APP_URL` + `/api/auth/microsoft/callback` |
| Google | Google Cloud console → your OAuth client → Authorized redirect URIs | `APP_URL` + `/api/auth/google/callback` |

For example, `https://example.com/meet-with/api/auth/microsoft/callback`. The setup page shows the exact address to copy.

## Check it

Open your booking page at the new address, book a test meeting, then use the link in the invitation to cancel it.

## If something's wrong

| What you see | What to do |
|---|---|
| Microsoft or Google says the redirect address doesn't match | Add the address in the table above exactly, including `https://` and the path |
| Microsoft says an admin has to approve the app | Ask your Microsoft 365 admin to grant consent under App registrations → your app → API permissions |
| An error in the logs says to build again | `APP_URL` changed after the site was built, so redeploy or run `docker compose up -d --build` |
| A page without any styling, or "not found" | Check that your website forwards everything under the path and keeps the path on the other side |

Invitations sent before the change still link to the old address, so keep it working until those meetings have passed. If you added or changed a path, the old links need a redirect.

When your website forwards visitors, many can seem to come from one address. Drawbridge allows 10 times as many requests per address when it runs under a path.
