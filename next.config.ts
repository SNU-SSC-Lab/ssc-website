import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async headers() {
    // what the board screen shows of the locker changes by the day, so no cache keeps a copy
    return [{ source: "/:locale/server/equipment/:path*", headers: [{ key: "Cache-Control", value: "private, no-store, max-age=0" }] }];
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
  images: {
    qualities: [75, 90],
  },
};

export default nextConfig;
  experimental: {
    globalNotFound: true, // app/global-not-found.tsx: there is no layout above [locale] that a 404 page could use
  },
