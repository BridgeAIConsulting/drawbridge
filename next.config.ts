import type { NextConfig } from "next";

const privatePage = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
];

// Booking pages can be embedded in a company's own website; everything else can't be framed.
const config: NextConfig = {
  poweredByHeader: false,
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
