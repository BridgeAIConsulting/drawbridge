import { missingSettings } from "@/lib/ready";

export const dynamic = "force-dynamic";

const STEPS = {
  database: `<h2>Add your database</h2>
    <p>In your Vercel project, open <b>Storage</b>, create a <b>Neon</b> Postgres database and connect it to this project.</p>`,
  secret: `<h2>Add your secret</h2>
    <p>Open <b>Settings &rarr; Environment Variables</b> and add <code>APP_SECRET</code> with a value of at least 32 random characters. Here's one made in your browser just now:</p>
    <p><code id="secret">Turn on JavaScript, or run: openssl rand -base64 32</code></p>
    <p>Keep a copy somewhere safe. You'll need it to finish setup.</p>
    <script>document.getElementById("secret").textContent = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))</script>`,
};

/** Shown on every address until the project has what it needs (see next.config.ts). Uses no database, since there isn't one. */
export function GET() {
  const steps = missingSettings().map((m) => STEPS[m]);
  const body = steps.length
    ? `<h1>Drawbridge is deployed. ${steps.length > 1 ? "Two things" : "One thing"} left to add.</h1><ol>${[
        ...steps,
        "<h2>Redeploy</h2><p>Open <b>Deployments</b>, choose the latest one and select <b>Redeploy</b>. Then reload this page.</p>",
      ].map((s) => `<li>${s}</li>`).join("")}</ol>`
    : "<h1>Nothing's missing here.</h1>";
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>Finish setting up Drawbridge</title>
<style>body{font:17px/1.6 system-ui,sans-serif;max-width:38rem;margin:0 auto;padding:3rem 1.25rem;color:#1b1f23}h1{font-size:2rem;line-height:1.2}h2{font-size:1.15rem;margin:0}p{margin:.4rem 0}ol{padding-left:1.4rem}li{margin:1.75rem 0;font-weight:700}li>*{font-weight:400}h2,b{font-weight:700}code{background:#f1f2f3;padding:.15rem .4rem;border-radius:4px;overflow-wrap:anywhere}</style></head><body>${body}</body></html>`,
    { status: steps.length ? 503 : 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
  );
}
