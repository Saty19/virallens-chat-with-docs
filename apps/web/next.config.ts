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
  experimental: {
    agentUpgrade: false,
    // Uploads go through the /api proxy; allow a bit more than the server's MAX_UPLOAD_MB (25 MB)
    // so the server, not the proxy, rejects oversized files with a readable error.
    proxyClientMaxBodySize: "30mb",
    proxyTimeout: 120_000, // answers from a hosted model can take a while
  },
};

export default nextConfig;
