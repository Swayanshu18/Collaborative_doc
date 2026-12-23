import type { NextConfig } from "next";

const config: NextConfig = {
  // Stops "next dev" from adding AGENTS.md to the project.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // These load native or dynamic modules at runtime, so they must not be bundled.
  serverExternalPackages: ["@libsql/client", "mammoth", "happy-dom"],
};

export default config;
