import type { NextConfig } from "next";

const apiUrl = process.env.API_URL || "http://localhost:4000";

const nextConfig: NextConfig = {
  // The browser only ever talks to this origin; /api is proxied to the Express server.
  // Same-origin keeps the session cookie first-party and avoids CORS entirely.
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${apiUrl}/api/:path*` }];
  },
  poweredByHeader: false,
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default nextConfig;
