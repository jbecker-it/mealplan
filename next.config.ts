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

// Statische Demo für GitHub Pages (demo/build.sh setzt MP_DEMO=1):
// reine HTML/JS-Seiten ohne Server; die API-Routen laufen im Browser
// (demo/backend). route.ts/manifest.ts werden über pageExtensions
// ausgeblendet, weil ein statischer Export keine Server-Routen kennt.
const demo = process.env.MP_DEMO === "1";
const basePath = demo ? process.env.MP_BASE_PATH || "" : "";

const nextConfig: NextConfig = {
  env: {
    MP_BUILD_COMMIT: buildCommit(),
    MP_BUILD_TIME: new Date().toISOString(),
    ...(demo
      ? {
          NEXT_PUBLIC_MP_DEMO: "1",
          NEXT_PUBLIC_BASE_PATH: basePath,
          NEXT_PUBLIC_MP_DEMO_VERSION: process.env.MP_DEMO_VERSION || "0",
          NEXT_PUBLIC_MP_DEMO_ENCRYPTED: process.env.MP_DEMO_ENCRYPTED || "0",
        }
      : {}),
  },
  ...(demo
    ? {
        output: "export" as const,
        basePath,
        trailingSlash: true,
        images: { unoptimized: true },
        // *.demo.tsx ersetzt die gleichnamige Seite (z. B. cook/[id]/page.demo.tsx)
        pageExtensions: ["demo.tsx", "tsx"],
      }
    : {}),
};

export default nextConfig;
