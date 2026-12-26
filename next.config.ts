import type { NextConfig } from "next";

import { parseEnv } from "./src/env";

// Fail at startup and at build time on a bad config.
parseEnv(process.env);

const headers = [
  // No other site may show the app in a frame, where a click could be tricked out of someone.
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  headers: async () => [{ source: "/(.*)", headers }],
};

export default nextConfig;
