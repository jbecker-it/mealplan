"use client";

import { useEffect, useState } from "react";
import { packsFor } from "@/lib/grammage";

// REWE-Werkzeuge der Einkaufsliste: Marktwahl + Verfügbarkeitsprüfung
// (MarketBar) und „Alternative finden“ (AlternativeDialog).

export interface Market {
  wwIdent: string;
  name: string;
  city: string | null;
  plz: string | null;
  street: string | null;
}

export type AvailStatus = "available" | "unavailable" | "found" | "none" | "error";

export interface SearchProduct {
  productId: string;
  title: string;
  brand: string | null;
  imageURL: string | null;
  grammage: string | null;
  priceCents: number | null;
  isVegan: boolean;
}

const euro = (cents: number) =>
  (cents / 100).toLocaleString("de-DE", { style: "currency", currency: "EUR" });

const marketLabel = (m: Market) => `${m.name}${m.city ? ` · ${m.city}` : m.plz ? ` · ${m.plz}` : ""}`;

/** SQLite-Zeit (UTC, „YYYY-MM-DD HH:MM:SS“) → „heute 14:05“ / „03.12. 09:10“ */
function fmtChecked(s: string): string {
  const d = new Date(s.replace(" ", "T") + "Z");
  if (isNaN(d.getTime())) return s;
  const time = d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  const today = new Date().toDateString() === d.toDateString();
  return today ? `heute ${time}` : `${d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" })} ${time}`;
}

// ---------- Marktwahl + Prüfen ----------

export function MarketBar({
  market,
  template,
  counts,
  lastCheck,
  onChanged,
}: {
  market: Market | null;
  template?: string;
  counts: Record<string, number>;
  lastCheck: string | null;
  onChanged: () => void;
}) {
  const [known, setKnown] = useState<Market[]>([]);
  const [searching, setSearching] = useState(false);
  const [q, setQ] = useState("");
  const [found, setFound] = useState<Market[] | null>(null);
  const [busy, setBusy] = useState<null | "search" | "switch" | "check">(null);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);

  useEffect(() => {
    fetch("/api/rewe/market")
      .then((r) => r.json())
      .then((j) => setKnown(j.markets || []))
      .catch(() => {});
  }, [market?.wwIdent]);

  async function searchMarkets() {
    if (!q.trim()) return;
    setBusy("search");
    setMsg(null);
    try {
      const r = await fetch(`/api/rewe/market?q=${encodeURIComponent(q.trim())}`);
      const j = await r.json();
      if (!r.ok) setMsg({ text: j.error || "Marktsuche fehlgeschlagen", error: true });
      else setFound(j.markets);
    } finally {
      setBusy(null);
    }
  }

  async function check() {
    setBusy("check");
    setMsg({ text: "Prüfe die Zutaten im Markt … das dauert etwas." });
    try {
      const r = await fetch("/api/rewe/availability", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ template }),
      });
      const j = await r.json();
      if (!r.ok) {
        setMsg({ text: j.error || "Prüfung fehlgeschlagen", error: true });
        return;
      }
      const c = j.counts as Record<AvailStatus, number>;
      const bad = c.unavailable + c.none;
      setMsg({
        text:
          `${j.checked} geprüft: ` +
          (bad ? `${bad} nicht verfügbar` : "alles verfügbar") +
          (c.error ? `, ${c.error} ohne Ergebnis` : ""),
        error: bad > 0,
      });
      onChanged();
    } catch {
      setMsg({ text: "Prüfung fehlgeschlagen (Verbindung)", error: true });
    } finally {
      setBusy(null);
    }
  }

  async function choose(m: Market) {
    setBusy("switch");
    setMsg(null);
    try {
      const r = await fetch("/api/rewe/market", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(m),
      });
      if (!r.ok) {
        setMsg({ text: "Markt konnte nicht gesetzt werden", error: true });
        return;
      }
      setSearching(false);
      setFound(null);
      setQ("");
      onChanged();
    } finally {
      setBusy(null);
    }
    // Neuer Markt → gleich prüfen, dafür wird er ja gewechselt
    await check();
  }

  const bad = (counts.unavailable || 0) + (counts.none || 0);
  const options = market && !known.some((k) => k.wwIdent === market.wwIdent) ? [market, ...known] : known;

  return (
    <div className="mb-4 rounded-2xl border border-line bg-card px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="shrink-0 text-sm font-semibold">REWE-Markt</span>
        {options.length > 0 && !searching ? (
          <select
            value={market?.wwIdent ?? ""}
            disabled={busy !== null}
            onChange={(e) => {
              if (e.target.value === "__search") {
                setSearching(true);
                return;
              }
              const m = options.find((o) => o.wwIdent === e.target.value);
              if (m) choose(m);
            }}
            className="min-w-[12rem] max-w-full flex-1 rounded-lg border border-line bg-background px-2 py-1.5 text-sm sm:flex-none"
          >
            {!market && <option value="">— Markt wählen —</option>}
            {options.map((m) => (
              <option key={m.wwIdent} value={m.wwIdent}>
                {marketLabel(m)}
              </option>
            ))}
            <option value="__search">Anderen Markt suchen …</option>
          </select>
        ) : (
          <div className="flex min-w-[14rem] flex-1 gap-2">
            <input
              value={q}
              autoFocus={searching}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && searchMarkets()}
              placeholder="PLZ, Stadt oder Adresse"
              className="min-w-0 flex-1 rounded-lg border border-line bg-background px-3 py-1.5 text-sm"
            />
            <button
              onClick={searchMarkets}
              disabled={busy !== null || !q.trim()}
              className="rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-background disabled:opacity-40"
            >
              {busy === "search" ? "…" : "Suchen"}
            </button>
            {options.length > 0 && (
              <button
                onClick={() => {
                  setSearching(false);
                  setFound(null);
                }}
                className="rounded-lg px-2 text-sm text-muted hover:text-foreground"
                title="Abbrechen"
              >
                ✕
              </button>
            )}
          </div>
        )}
        <button
          onClick={check}
          disabled={!market || busy !== null}
          title="Prüft, ob die Produkte im Online-Sortiment des Markts (Abholung/Lieferung) gelistet sind"
          className="rounded-lg border border-accent/50 px-3 py-1.5 text-sm font-medium text-accent transition hover:bg-accent/10 disabled:opacity-40"
        >
          {busy === "check" ? "Prüfe …" : "Verfügbarkeit prüfen"}
        </button>
        {!msg && lastCheck && (
          <span className={`text-xs ${bad ? "text-warn" : "text-muted"}`}>
            Geprüft {fmtChecked(lastCheck)}
            {bad ? ` · ${bad} nicht verfügbar` : " · alles verfügbar"}
          </span>
        )}
        {msg && (
          <span className={`text-xs ${msg.error ? "text-warn" : "text-muted"} ${busy === "check" ? "animate-pulse" : ""}`}>
            {msg.text}
          </span>
        )}
      </div>

      {found && (
        <ul className="mt-2 max-h-64 divide-y divide-line overflow-y-auto">
          {found.length === 0 && <li className="py-2 text-sm text-muted">Kein Markt gefunden.</li>}
          {found.map((m) => (
            <li key={m.wwIdent} className="flex items-center gap-3 py-2">
              <span className="min-w-0 flex-1 text-sm">
                <span className="block truncate">{m.name}</span>
                <span className="text-xs text-muted">{[m.street, m.plz, m.city].filter(Boolean).join(", ")}</span>
              </span>
              {market?.wwIdent === m.wwIdent ? (
                <span className="text-xs text-accent">aktiv</span>
              ) : (
                <button
                  onClick={() => choose(m)}
                  disabled={busy !== null}
                  className="rounded-lg border border-line px-3 py-1 text-sm hover:border-accent"
                >
                  Verwenden
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---------- Status-Markierung pro Zutat ----------

const STATUS: Record<AvailStatus, { icon: string; label: string; cls: string }> = {
  available: { icon: "✓", label: "Im Markt gelistet", cls: "text-accent" },
  unavailable: { icon: "⚠", label: "Im Markt nicht gelistet", cls: "text-warn" },
  found: { icon: "✓", label: "Ohne Zuordnung — im Markt gibt es passende Produkte", cls: "text-muted" },
  none: { icon: "⚠", label: "Ohne Zuordnung — die Suche im Markt findet nichts", cls: "text-warn" },
  error: { icon: "?", label: "Prüfung fehlgeschlagen", cls: "text-muted" },
};

export const isUnavailable = (s: AvailStatus | undefined | null) => s === "unavailable" || s === "none";

export function AvailBadge({ status, checkedAt }: { status: AvailStatus; checkedAt: string }) {
  const s = STATUS[status];
  return (
    <span className={`mr-1 font-semibold ${s.cls}`} title={`${s.label} (geprüft ${fmtChecked(checkedAt)})`}>
      {s.icon}
    </span>
  );
}

// ---------- Bild-Großansicht ----------

/** Produktbild groß anzeigen, ohne die Seite zu verlassen (Tippen/Esc schließt). */
export function ImageLightbox({
  src,
  title,
  brand,
  details = [],
  href,
  onClose,
}: {
  src: string;
  title: string;
  brand?: string | null;
  details?: Array<string | null | undefined>;
  href?: string;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    // Hintergrund nicht mitscrollen
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const info = details.filter(Boolean).join(" · ");
  return (
    <div
      className="fixed inset-0 z-[60] flex flex-col items-center justify-center bg-black/85 p-4"
      onClick={(e) => {
        // nicht bis zu einem darunterliegenden Dialog durchreichen
        e.stopPropagation();
        onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <button
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
        className="absolute right-3 top-3 rounded-full bg-black/50 px-3 py-1.5 text-lg text-white/80 hover:text-white"
        aria-label="Schließen"
      >
        ✕
      </button>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={title}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[70vh] w-auto max-w-full rounded-xl bg-white object-contain p-3 sm:max-w-xl"
      />
      <div className="mt-3 max-w-xl text-center text-sm text-white" onClick={(e) => e.stopPropagation()}>
        <div>
          {brand ? <span className="text-white/60">{brand} · </span> : null}
          {title}
        </div>
        {info && <div className="mt-0.5 text-xs text-white/60">{info}</div>}
        {href && (
          <a
            href={href}
            target="_blank"
            rel="noreferrer"
            className="mt-2 inline-block rounded-lg border border-white/30 px-3 py-1 text-xs text-white/80 hover:text-white"
          >
            Im REWE-Shop ansehen ↗
          </a>
        )}
      </div>
    </div>
  );
}

// ---------- Alternative finden ----------

export interface AltTarget {
  ingredientId: number;
  name: string;
  neededG: number;
  status: AvailStatus | null;
  current: { title: string; brand: string | null } | null;
  // feste Zuordnung, falls gerade eine einmalige Alternative aktiv ist
  override: { originalTitle: string | null } | null;
}

/** Titel ohne Mengenangaben/Zahlen: „Ja! Haferflocken 500g“ → „Ja! Haferflocken“ */
const shortTitle = (t: string) =>
  t
    .split(/\s+/)
    .filter((w) => !/\d/.test(w))
    .join(" ")
    .trim();

export function AlternativeDialog({
  target,
  template,
  market,
  onClose,
  onDone,
}: {
  target: AltTarget;
  template?: string;
  market: Market | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const [q, setQ] = useState(target.name);
  const [results, setResults] = useState<SearchProduct[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState<SearchProduct | null>(null);

  async function search(term: string) {
    if (!term.trim()) return;
    setQ(term);
    setBusy(true);
    setError(null);
    try {
      const r = await fetch(`/api/rewe/search?n=20&q=${encodeURIComponent(term.trim())}`);
      const j = await r.json();
      if (!r.ok) {
        setError(j.error || "Suche fehlgeschlagen");
        setResults(null);
      } else setResults(j.products || []);
    } catch {
      setError("Suche fehlgeschlagen (Verbindung)");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (market) search(target.name);
    // nur beim Öffnen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function post(body: Record<string, unknown>) {
    const r = await fetch("/api/list", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ template, ingredientId: target.ingredientId, ...body }),
    });
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      throw new Error(j.error || "Speichern fehlgeschlagen");
    }
  }

  async function act(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      onDone();
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  // Nur für diesen Einkauf
  const once = (p: SearchProduct) => act(() => post({ override: p.productId, product: p }));

  // Feste Zuordnung ändern + einmalige Alternative aufheben
  const forever = (p: SearchProduct) =>
    act(async () => {
      const r = await fetch("/api/rewe/mapping", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ingredientId: target.ingredientId, productId: p.productId, product: p }),
      });
      if (!r.ok) {
        const j = await r.json().catch(() => ({}));
        throw new Error(j.error || "Zuordnung fehlgeschlagen");
      }
      if (target.override) await post({ override: null });
    });

  const chips = [
    target.name,
    ...(target.override?.originalTitle ? [shortTitle(target.override.originalTitle)] : []),
    ...(target.current ? [shortTitle(target.current.title)] : []),
  ].filter((c, i, a) => c && a.indexOf(c) === i);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-4 pt-10" onClick={onClose}>
      <div
        className="w-full max-w-lg rounded-2xl border border-line bg-card p-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-2 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-semibold">Alternative für „{target.name}“</h3>
            <p className="text-xs text-muted">
              {market ? `Im Sortiment von ${marketLabel(market)}` : "Kein Markt gewählt"}
            </p>
          </div>
          <button onClick={onClose} className="text-muted hover:text-foreground" aria-label="Schließen">
            ✕
          </button>
        </div>

        {target.override ? (
          <div className="mb-3 rounded-lg border border-line bg-background/50 p-2.5 text-xs">
            <div className="mb-1.5">
              <span className="text-muted">Einmalig statt </span>
              {target.override.originalTitle ?? "–"}
              {target.current && (
                <>
                  <span className="text-muted">: </span>
                  {target.current.title}
                </>
              )}
            </div>
            <button
              onClick={() => act(() => post({ override: null }))}
              disabled={busy}
              className="rounded-lg border border-line px-2.5 py-1 hover:border-accent disabled:opacity-40"
            >
              ↩ Zurück zum Original
            </button>
          </div>
        ) : (
          target.current &&
          isUnavailable(target.status) && (
            <p className="mb-3 text-xs text-warn">
              ⚠ {target.current.brand ? `${target.current.brand} · ` : ""}
              {target.current.title} ist in diesem Markt nicht gelistet.
            </p>
          )
        )}

        <div className="flex gap-2">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && search(q)}
            disabled={!market}
            placeholder="Suchbegriff"
            className="min-w-0 flex-1 rounded-lg border border-line bg-background px-3 py-2 text-sm"
          />
          <button
            onClick={() => search(q)}
            disabled={busy || !market || !q.trim()}
            className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-background disabled:opacity-40"
          >
            {busy ? "…" : "Suchen"}
          </button>
        </div>
        {chips.length > 1 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {chips.map((c) => (
              <button
                key={c}
                onClick={() => search(c)}
                disabled={busy || !market}
                className="max-w-full truncate rounded-full border border-line px-2.5 py-0.5 text-xs text-muted hover:text-foreground"
              >
                {c}
              </button>
            ))}
          </div>
        )}

        {error && <p className="mt-2 text-sm text-danger">{error}</p>}
        {results && results.length === 0 && !busy && (
          <p className="mt-3 text-sm text-muted">Nichts gefunden — anderen Suchbegriff probieren.</p>
        )}

        <ul className="mt-3 max-h-[55vh] divide-y divide-line overflow-y-auto">
          {results?.map((p) => {
            const packs = packsFor(target.neededG, p.grammage);
            return (
              <li key={p.productId} className="flex items-center gap-3 py-2">
                {p.imageURL ? (
                  <button
                    onClick={() => setZoom(p)}
                    title="Bild groß anzeigen"
                    className="h-10 w-10 shrink-0 overflow-hidden rounded-md border border-line bg-white hover:border-accent"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p.imageURL} alt="" className="h-full w-full object-contain" />
                  </button>
                ) : (
                  <span className="h-10 w-10 shrink-0 rounded-md border border-dashed border-line" />
                )}
                <span className="min-w-0 flex-1 text-sm">
                  <span className="line-clamp-2">
                    {p.brand ? <span className="text-muted">{p.brand} · </span> : null}
                    {p.title}
                    {p.isVegan && " 🌱"}
                  </span>
                  <span className="block text-xs text-muted">
                    {p.grammage ?? ""}
                    {p.priceCents != null && (
                      <>
                        {p.grammage ? " · " : ""}
                        {packs != null && packs > 1 ? `${packs}× ${euro(p.priceCents)} = ` : ""}
                        <span className="font-medium text-foreground">
                          {euro(p.priceCents * (packs ?? 1))}
                        </span>
                      </>
                    )}
                  </span>
                </span>
                <span className="flex shrink-0 flex-col gap-1">
                  <button
                    onClick={() => once(p)}
                    disabled={busy}
                    title="Nur für diesen Einkauf verwenden — die feste Zuordnung bleibt"
                    className="rounded-lg bg-accent px-2.5 py-1 text-xs font-semibold text-background disabled:opacity-40"
                  >
                    Nur diesmal
                  </button>
                  <button
                    onClick={() => forever(p)}
                    disabled={busy}
                    title="Als feste REWE-Zuordnung dieser Zutat speichern"
                    className="rounded-lg border border-line px-2.5 py-1 text-xs text-muted hover:text-foreground disabled:opacity-40"
                  >
                    Dauerhaft
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
      </div>
      {zoom?.imageURL && (
        <ImageLightbox
          src={zoom.imageURL}
          title={zoom.title}
          brand={zoom.brand}
          details={[zoom.grammage, zoom.priceCents != null ? euro(zoom.priceCents) : null]}
          onClose={() => setZoom(null)}
        />
      )}
    </div>
  );
}
