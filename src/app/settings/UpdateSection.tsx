"use client";

// Einstellungen → Aktualisierungen: nach neuer Version suchen (git fetch)
// und installieren. Während der Installation startet der Server neu —
// die Seite fragt den Status so lange ab, bis die neue Version antwortet.
import { useCallback, useEffect, useRef, useState } from "react";

interface Commit {
  hash: string;
  short: string;
  subject: string;
  date: string;
}

interface UpdateStatus {
  state: "running" | "done" | "failed";
  step: string;
  message: string;
  from: string;
  to: string;
  startedAt: string;
  finishedAt: string | null;
}

interface Info {
  git: boolean;
  error?: string;
  head?: Commit;
  branch?: string;
  upstream?: string;
  dirty?: string[];
  buildCommit: string;
  buildTime: string;
  checked?: boolean;
  checkedAt?: string;
  behind?: number;
  ahead?: number;
  commits?: Commit[];
  latest?: Commit;
  canInstall: boolean;
  blocker: string | null;
  status: UpdateStatus | null;
  log: string;
}

const STEPS: Record<string, string> = {
  fetch: "Neueste Version laden",
  stop: "Server stoppen",
  build: "Abhängigkeiten + Build",
  start: "Server starten",
};
const STEP_ORDER = ["fetch", "stop", "build", "start"];
// Schritte aus update.sh → Position in STEP_ORDER
const STEP_POS: Record<string, number> = { queued: 0, fetch: 0, pull: 0, stop: 1, build: 2, rollback: 2, start: 3 };

function fmtDate(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("de-DE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function UpdateSection() {
  const [info, setInfo] = useState<Info | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Installation läuft (auch wenn der Server gerade nicht antwortet)
  const [installing, setInstalling] = useState(false);
  const [offline, setOffline] = useState(false);
  const [finished, setFinished] = useState<"done" | "failed" | null>(null);
  const [showLog, setShowLog] = useState(false);
  const pollStart = useRef(0);

  const fetchInfo = useCallback(async (check = false): Promise<Info | null> => {
    const r = await fetch(`/api/update${check ? "?check=1" : ""}`, { cache: "no-store" });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const d = (await r.json()) as Info & { ok?: boolean };
    setInfo(d);
    return d;
  }, []);

  // Beim Öffnen: lokale Version + ggf. laufendes Update fortsetzen
  useEffect(() => {
    fetchInfo()
      .then((d) => {
        if (d?.status?.state === "running") {
          pollStart.current = Date.now();
          setInstalling(true);
        }
      })
      .catch(() => setError("Versionsinfo konnte nicht geladen werden."));
  }, [fetchInfo]);

  // Status abfragen, bis die neue Version läuft oder das Update scheitert
  useEffect(() => {
    if (!installing) return;
    let stop = false;
    const tick = async () => {
      try {
        const d = await fetchInfo();
        if (stop || !d) return;
        setOffline(false);
        const s = d.status;
        if (s?.state === "failed") {
          setInstalling(false);
          setFinished("failed");
          setShowLog(true);
        } else if (s?.state === "done" && (!s.to || d.buildCommit === s.to)) {
          setInstalling(false);
          setFinished("done");
        }
      } catch {
        // Server wird gerade neu gebaut/gestartet
        if (!stop) setOffline(true);
      }
    };
    const id = window.setInterval(tick, 2500);
    tick();
    return () => {
      stop = true;
      window.clearInterval(id);
    };
  }, [installing, fetchInfo]);

  async function check() {
    setChecking(true);
    setError(null);
    setFinished(null);
    try {
      const d = await fetchInfo(true);
      if (d && d.git && !d.checked && d.error) setError(d.error);
    } catch {
      setError("Keine Verbindung zum Server.");
    } finally {
      setChecking(false);
    }
  }

  async function install() {
    const n = info?.behind ?? 0;
    const ok = window.confirm(
      `UPDATE INSTALLIEREN?\n\n${n} neue Änderung${n === 1 ? "" : "en"} werden installiert. ` +
        "Die App wird dafür neu gebaut und neu gestartet — sie ist ca. 1–2 Minuten nicht erreichbar.\n\n" +
        "Die Datenbank wird vorher automatisch in data/backups/ gesichert."
    );
    if (!ok) return;
    setError(null);
    setFinished(null);
    setShowLog(false);
    try {
      const r = await fetch("/api/update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: true }),
      });
      const d = await r.json();
      if (!r.ok || !d.ok) {
        setError(d.error ?? "Update konnte nicht gestartet werden.");
        return;
      }
      pollStart.current = Date.now();
      setInstalling(true);
    } catch {
      setError("Keine Verbindung zum Server.");
    }
  }

  const btn =
    "rounded-lg bg-accent px-4 py-1.5 text-sm font-semibold text-background hover:opacity-90 disabled:opacity-50";
  const ghost =
    "rounded-lg border border-line px-4 py-1.5 text-sm font-semibold hover:bg-card disabled:opacity-50";

  const status = info?.status ?? null;
  const running = info?.buildCommit ? info.buildCommit.slice(0, 7) : null;
  const stale =
    !!info?.git && !!info.head && !!info.buildCommit && info.head.hash !== info.buildCommit;
  const behind = info?.checked ? info.behind ?? 0 : 0;
  const ahead = info?.checked ? info.ahead ?? 0 : 0;
  const dirty = info?.dirty ?? [];
  const blockReason =
    info?.blocker ??
    (ahead > 0
      ? `Lokal gibt es ${ahead} eigene Commit(s), die nicht im Upstream sind — Update per Web nicht möglich.`
      : dirty.length
        ? `Lokal geänderte Dateien: ${dirty.slice(0, 5).join(", ")}${dirty.length > 5 ? " …" : ""} — bitte zuerst bereinigen.`
        : null);
  const longWait = installing && Date.now() - pollStart.current > 10 * 60 * 1000;
  const curStep = status?.state === "running" ? status.step : null;
  // Server antwortet nicht = er wird gerade gebaut/gestartet
  const stepIdx = Math.max(STEP_POS[curStep ?? ""] ?? 0, offline ? 2 : 0);

  return (
    <section className="mb-6 rounded-xl border border-line bg-card/50 p-4">
      <p className="mb-1 text-sm font-semibold">Aktualisierungen</p>

      {/* Versionsinfo */}
      {info ? (
        info.git && info.head ? (
          <div className="mb-3 text-sm text-muted">
            <p>
              Version{" "}
              <code className="font-mono text-foreground">{running ?? info.head.short}</code>{" "}
              vom {fmtDate(info.head.date)}
              {info.upstream && (
                <span>
                  {" "}
                  · Quelle <code className="font-mono text-xs">{info.upstream}</code>
                </span>
              )}
            </p>
            <p className="truncate text-xs">{info.head.subject}</p>
            {stale && !installing && (
              <p className="mt-1 text-xs text-amber-300">
                Der Code ({info.head.short}) ist neuer als die laufende Version ({running}) —
                Neustart nötig: <code>./mealplan.sh restart</code>
              </p>
            )}
          </div>
        ) : (
          <p className="mb-3 text-sm text-amber-300">
            Kein Git-Repository gefunden — Updates nur manuell möglich.
            {info.error && <span className="block text-xs text-muted">{info.error}</span>}
          </p>
        )
      ) : (
        <p className="mb-3 text-sm text-muted">Version wird geladen…</p>
      )}

      {/* Installation läuft */}
      {installing && (
        <div className="mb-3 rounded-lg border border-accent/40 bg-accent/5 p-3 text-sm">
          <p className="mb-2 font-semibold">
            Update wird installiert …{" "}
            <span className="inline-block animate-spin" aria-hidden>
              ⟳
            </span>
          </p>
          <ol className="mb-2 space-y-0.5 text-xs">
            {STEP_ORDER.map((s, me) => {
              const done = me < stepIdx;
              const active = me === stepIdx;
              return (
                <li key={s} className={active ? "text-foreground" : done ? "text-muted" : "text-muted/60"}>
                  {done ? "✓" : active ? "▸" : "·"} {STEPS[s]}
                </li>
              );
            })}
          </ol>
          <p className="text-xs text-muted">
            {offline
              ? "Server wird neu gebaut und gestartet — die Seite wartet automatisch."
              : status?.message}
          </p>
          {longWait && (
            <p className="mt-2 text-xs text-amber-300">
              Das dauert ungewöhnlich lange. Auf dem Server prüfen:{" "}
              <code>./mealplan.sh status</code> bzw. <code>logs/update.log</code>
            </p>
          )}
        </div>
      )}

      {/* Ergebnis */}
      {finished === "done" && (
        <div className="mb-3 rounded-lg border border-line bg-card p-3 text-sm">
          <p className="mb-2">✓ {status?.message ?? "Update installiert."}</p>
          <button onClick={() => window.location.reload()} className={btn}>
            Seite neu laden
          </button>
        </div>
      )}
      {(finished === "failed" || (!installing && status?.state === "failed" && !finished)) && (
        <div className="mb-3 rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-300">
          <p>✕ {status?.message ?? "Update fehlgeschlagen."}</p>
          {info?.log && (
            <button onClick={() => setShowLog((v) => !v)} className="mt-1 text-xs underline">
              {showLog ? "Log ausblenden" : "Log anzeigen"}
            </button>
          )}
          {showLog && info?.log && (
            <pre
              ref={(el) => {
                // ans Ende scrollen — dort steht der Fehler
                if (el) el.scrollTop = el.scrollHeight;
              }}
              className="mt-2 max-h-60 overflow-auto rounded bg-black/40 p-2 text-[11px] leading-snug text-muted whitespace-pre-wrap">
              {info.log}
            </pre>
          )}
        </div>
      )}
      {error && (
        <div className="mb-3 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-300">
          {error}
        </div>
      )}

      {/* Prüfergebnis */}
      {info?.checked && !installing && finished !== "done" && (
        <div className="mb-3 text-sm">
          {behind === 0 ? (
            <p>✓ Du hast die neueste Version. <span className="text-xs text-muted">(geprüft {fmtDate(info.checkedAt)})</span></p>
          ) : (
            <>
              <p className="mb-2 font-semibold text-accent">
                {behind} neue Änderung{behind === 1 ? "" : "en"} verfügbar
                {info.latest && (
                  <span className="font-normal text-muted"> · Stand {fmtDate(info.latest.date)}</span>
                )}
              </p>
              <ul className="mb-3 max-h-56 space-y-1 overflow-auto rounded-lg border border-line bg-card p-2 text-xs">
                {info.commits?.map((c) => (
                  <li key={c.hash} className="flex gap-2">
                    <code className="shrink-0 font-mono text-muted">{c.short}</code>
                    <span className="min-w-0 flex-1">{c.subject}</span>
                    <span className="hidden shrink-0 text-muted sm:inline">{fmtDate(c.date)}</span>
                  </li>
                ))}
                {behind > (info.commits?.length ?? 0) && (
                  <li className="text-muted">… und {behind - (info.commits?.length ?? 0)} weitere</li>
                )}
              </ul>
            </>
          )}
          {blockReason && behind > 0 && (
            <p className="mb-2 text-xs text-amber-300">{blockReason}</p>
          )}
        </div>
      )}

      {!installing && (
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={check} disabled={checking || !info?.git} className={behind > 0 ? ghost : btn}>
            {checking ? "Suche …" : "Nach Updates suchen"}
          </button>
          {behind > 0 && finished !== "done" && (
            <button onClick={install} disabled={!!blockReason} className={btn}>
              Jetzt aktualisieren
            </button>
          )}
        </div>
      )}
    </section>
  );
}
