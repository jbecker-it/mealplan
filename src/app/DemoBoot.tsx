"use client";

// Nur im statischen Demo-Build (GitHub Pages, MP_DEMO=1): leitet alle
// /api/*-Aufrufe an das Demo-Backend im Browser (demo/backend, sql.js) um
// und zeigt oben einen Hinweis-Balken. Im normalen Betrieb: nichts.
import { useState } from "react";

const DEMO = process.env.NEXT_PUBLIC_MP_DEMO === "1";
const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

type Backend = {
  handle: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  resetDemo: () => Promise<void>;
};
let backend: Promise<Backend> | null = null;
const loadBackend = () =>
  (backend ??= (new Function("u", "return import(u)") as (u: string) => Promise<Backend>)(
    `${BASE}/demo/backend.js?v=${process.env.NEXT_PUBLIC_MP_DEMO_VERSION ?? ""}`
  ));

if (DEMO && typeof window !== "undefined" && !(window as { __mpDemo?: boolean }).__mpDemo) {
  (window as { __mpDemo?: boolean }).__mpDemo = true;
  (globalThis as { __MP_BASE__?: string }).__MP_BASE__ = BASE;
  (globalThis as { __MP_DEMO_VERSION__?: string }).__MP_DEMO_VERSION__ =
    process.env.NEXT_PUBLIC_MP_DEMO_VERSION ?? "0";
  const orig = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const path = new URL(url, window.location.href).pathname;
    if (path.startsWith("/api/") || path.startsWith(`${BASE}/api/`))
      return loadBackend().then((b) => b.handle(input, init));
    return orig(input, init);
  };
  void loadBackend();
}

export default function DemoBoot() {
  const [busy, setBusy] = useState(false);
  if (!DEMO) return null;
  return (
    <div className="flex items-center justify-center gap-2 border-b border-amber-500/40 bg-amber-500/15 px-3 py-1 text-[11px] text-amber-200 sm:gap-3 sm:py-1.5 sm:text-xs">
      <span>
        <b>Demo</b>
        <span className="hidden sm:inline"> · läuft komplett im Browser — Änderungen bleiben nur auf diesem Gerät</span>
        <span className="sm:hidden"> · Daten nur in diesem Browser</span>
      </span>
      <button
        disabled={busy}
        onClick={async () => {
          if (!confirm("Alle Änderungen verwerfen und die Demo-Daten neu laden?")) return;
          setBusy(true);
          await (await loadBackend()).resetDemo();
          window.location.reload();
        }}
        className="shrink-0 rounded-md border border-amber-500/50 px-2 py-0.5 font-semibold hover:bg-amber-500/20"
      >
        Zurücksetzen
      </button>
    </div>
  );
}
