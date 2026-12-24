import type { NextConfig } from "next";

import { parseEnv } from "./src/env";

// Fail at startup and at build time on a bad config.
parseEnv(process.env);

const nextConfig: NextConfig = {};

export default nextConfig;
