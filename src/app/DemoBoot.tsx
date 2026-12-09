"use client";

// Nur im statischen Demo-Build (GitHub Pages, MP_DEMO=1): leitet alle
// /api/*-Aufrufe an das Demo-Backend im Browser (demo/backend, sql.js) um,
// zeigt oben einen Hinweis-Balken und — bei verschlüsselten Demo-Daten —
// eine Passwortabfrage. Im normalen Betrieb: nichts.
import { useEffect, useState } from "react";

const DEMO = process.env.NEXT_PUBLIC_MP_DEMO === "1";
const ENCRYPTED = process.env.NEXT_PUBLIC_MP_DEMO_ENCRYPTED === "1";
const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

type Backend = {
  handle: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  resetDemo: () => Promise<void>;
  status: () => Promise<"ready" | "locked">;
  unlock: (password: string) => Promise<boolean>;
};
let backend: Promise<Backend> | null = null;
const loadBackend = () =>
  (backend ??= (new Function("u", "return import(u)") as (u: string) => Promise<Backend>)(
    `${BASE}/demo/backend.js?v=${process.env.NEXT_PUBLIC_MP_DEMO_VERSION ?? ""}`
  ));

if (DEMO && typeof window !== "undefined" && !(window as { __mpDemo?: boolean }).__mpDemo) {
  (window as { __mpDemo?: boolean }).__mpDemo = true;
  const g = globalThis as { __MP_BASE__?: string; __MP_DEMO_VERSION__?: string; __MP_DEMO_ENC__?: string };
  g.__MP_BASE__ = BASE;
  g.__MP_DEMO_VERSION__ = process.env.NEXT_PUBLIC_MP_DEMO_VERSION ?? "0";
  g.__MP_DEMO_ENC__ = ENCRYPTED ? "1" : "0";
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

function Unlock({ state, onUnlocked }: { state: "checking" | "locked"; onUnlocked: () => void }) {
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-background px-4">
      <form
        className="w-full max-w-sm rounded-2xl border border-line bg-card p-6"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!pw || busy) return;
          setBusy(true);
          setErr("");
          const ok = await (await loadBackend()).unlock(pw);
          setBusy(false);
          if (ok) onUnlocked();
          else setErr("Falsches Passwort");
        }}
      >
        <h1 className="mb-1 text-xl font-semibold">
          <span className="text-accent">Mealplan</span> · Demo
        </h1>
        <p className="mb-4 text-sm text-muted">Die Demo-Daten sind geschützt. Bitte Passwort eingeben.</p>
        {state === "checking" ? (
          <p className="text-sm text-muted">Lädt…</p>
        ) : (
          <>
            <input
              type="password"
              autoFocus
              autoComplete="current-password"
              value={pw}
              onChange={(e) => setPw(e.target.value)}
              placeholder="Passwort"
              className="mb-3 w-full rounded-lg border border-line bg-background px-3 py-2 outline-none focus:border-accent"
            />
            {err && <p className="mb-3 text-sm text-red-400">{err}</p>}
            <button
              disabled={busy || !pw}
              className="w-full rounded-lg bg-accent px-3 py-2 font-semibold text-background disabled:opacity-50"
            >
              {busy ? "Entschlüssele…" : "Öffnen"}
            </button>
          </>
        )}
      </form>
    </div>
  );
}

export default function DemoBoot() {
  const [busy, setBusy] = useState(false);
  const [lock, setLock] = useState<"checking" | "locked" | "open">(ENCRYPTED ? "checking" : "open");

  useEffect(() => {
    if (!DEMO || !ENCRYPTED) return;
    loadBackend()
      .then((b) => b.status())
      .then((s) => setLock(s === "locked" ? "locked" : "open"))
      .catch(() => setLock("locked"));
  }, []);

  if (!DEMO) return null;
  return (
    <>
      {lock !== "open" && <Unlock state={lock} onUnlocked={() => setLock("open")} />}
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
    </>
  );
}
