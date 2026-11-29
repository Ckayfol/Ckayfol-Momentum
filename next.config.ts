import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  agentRules: false,
  outputFileTracingExcludes: {
    "/**": [
      "./{data,uploads,attachments,backups,logs,storage,exports,secrets,.legacy-migrations,.legacy-maintenance}/**/*",
      "./public/templates/**/*",
      "./.env*",
      "./Ckayfol_Momentum_Handoff*.md",
    ],
  },
  experimental: {
    serverActions: {
      bodySizeLimit: "2gb",
    },
  },
};

export default nextConfig;
