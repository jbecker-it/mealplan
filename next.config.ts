import type { NextConfig } from "next";
import { execSync } from "node:child_process";

// Git-Commit des Builds — zeigt in den Einstellungen, welche Version
// tatsächlich läuft (und ob ein Update nach dem Neustart aktiv ist).
function buildCommit(): string {
  try {
    return execSync("git rev-parse HEAD", { stdio: ["ignore", "pipe", "ignore"] })
      .toString()
      .trim();
  } catch {
    return "";
  }
}

const nextConfig: NextConfig = {
  env: {
    MP_BUILD_COMMIT: buildCommit(),
    MP_BUILD_TIME: new Date().toISOString(),
  },
};

export default nextConfig;
