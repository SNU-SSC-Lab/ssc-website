import type { NextConfig } from "next";

// No other site may show ours in a frame, where a visitor could press our buttons without seeing them. script-src and the
// other lists are left out: Next.js writes scripts into its static pages, so they need a nonce, and with it every page
// has to be made anew for each visit.
const security = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
];

const nextConfig: NextConfig = {
  async headers() {
    // what the board screen shows of the locker changes by the day, so no cache keeps a copy
    const noCopy = { source: "/:locale/server/equipment/:path*", headers: [{ key: "Cache-Control", value: "private, no-store, max-age=0" }] };
    return [{ source: "/:path*", headers: security }, noCopy];
  },
  async redirects() {
    return [
      // the old production address; preview deployments have other hosts and stay reachable
      {
        source: "/:path*",
        has: [{ type: "host", value: "ssc-website-black\\.vercel\\.app" }],
        destination: "https://www.snussc.com/:path*",
        permanent: true,
      },
      // the MyChip project page moved under its program
      { source: "/:locale(ko|en)/projects", destination: "/:locale/programs/chip-design/mychip-2026-fall", permanent: true },
    ];
  },
  experimental: {
    globalNotFound: true, // app/global-not-found.tsx: there is no layout above [locale] that a 404 page could use
  },
  images: {
    qualities: [75, 90],
    // not /file/…: the optimizer would keep a paper's picture longer than the hour that SPEC-0007 allows
    localPatterns: [{ pathname: "/images/**" }, { pathname: "/gallery/**" }, { pathname: "/chip/**" }],
  },
};

export default nextConfig;
