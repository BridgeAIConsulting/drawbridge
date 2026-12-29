import type { NextConfig } from "next";
import { missingSettings } from "./lib/ready";

// APP_URL can include a path, such as https://company.com/meet-with. Next needs to know it at build time.
const site = process.env.APP_URL ? new URL(process.env.APP_URL) : null;
const basePath = site?.pathname.replace(/\/+$/, "") ?? "";

const privatePage = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
];

// Booking pages can be embedded in a company's own website; everything else can't be framed.
const config: NextConfig = {
  poweredByHeader: false,
  basePath,
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
  // When the company's website forwards a path here, forms are sent from its address rather than ours.
  experimental: { serverActions: { allowedOrigins: site ? [site.host] : [] } },
  // Until a new Vercel project has its database and secret, every address explains what to add.
  // Vercel's reminder timer always calls /api/reminders, so pass it on when the site lives under a path.
  async rewrites() {
    if (process.env.VERCEL && missingSettings().length) {
      return { beforeFiles: [{ source: "/:path*", destination: "/not-ready" }] };
    }
    if (!basePath) return [];
    const origin = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : site!.origin;
    return [{ source: "/api/reminders", destination: `${origin}${basePath}/api/reminders`, basePath: false }];
  },
  serverExternalPackages: ["pg"],
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      ...["/admin/:path*", "/setup", "/login", "/m/:path*"].map((source) => ({ source, headers: privatePage })),
    ];
  },
};

export default config;
