"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { fmtQty, isCountable } from "@/lib/units";
import {
  MarketBar,
  AlternativeDialog,
  AvailBadge,
  ImageLightbox,
  isUnavailable,
  type AltTarget,
  type AvailStatus,
  type Market,
} from "./ReweTools";

interface Rewe {
  productId: string;
  title: string;
  image: string | null;
  priceCents: number | null;
  vegan: boolean;
  grammage: string | null;
  brand: string | null;
  url: string;
  packs: number | null;
  costCents: number | null;
}
interface Item {
  id: number;
  name: string;
  category: string;
  ingredient_id: number;
  amounts: Array<{ qty: number | null; unit: string }>;
  used_in: string;
  checked: boolean;
  shop_url: string;
  rewe: Rewe | null;
  needed_g: number;
  availability: { status: AvailStatus; checkedAt: string } | null;
  // einmalige Alternative aktiv (originalTitle = feste Zuordnung)
  override: { originalTitle: string | null } | null;
}
interface Group {
  category: string;
  items: Item[];
}
interface ListData {
  template?: string;
  groups: Group[];
  total: number;
  checkedCount: number;
  rewe: {
    totalCents: number;
    mappedCount: number;
    unmappedCount: number;
    market: Market | null;
    availability: { counts: Record<string, number>; lastCheck: string | null };
  };
}

const euro = (cents: number) =>
  (cents / 100).toLocaleString("de-DE", { style: "currency", currency: "EUR" });

// Wie oft das Produkt in den Warenkorb muss (nur wenn die Packungsgröße bekannt ist)
const packHint = (it: Item) => (it.rewe?.packs != null ? `${it.rewe.packs}×` : "");

export default function ListClient() {
  const [data, setData] = useState<ListData | null>(null);
  const [alt, setAlt] = useState<AltTarget | null>(null);
  const [zoom, setZoom] = useState<Item | null>(null);

  const load = useCallback(() => {
    fetch("/api/list").then((r) => r.json()).then(setData).catch(() => {});
  }, []);

  useEffect(load, [load]);

  async function toggle(it: Item) {
    if (!data) return;
    const next = !it.checked;
    // optimistisch, ohne State zu mutieren
    setData({
      ...data,
      checkedCount: data.checkedCount + (next ? 1 : -1),
      groups: data.groups.map((g) => ({
        ...g,
        items: g.items.map((x) => (x.ingredient_id === it.ingredient_id ? { ...x, checked: next } : x)),
      })),
    });
    await fetch("/api/list", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ template: data.template, ingredientId: it.ingredient_id, checked: next }),
    });
  }

  async function resetChecks() {
    if (!data) return;
    const hasOverrides = data.groups.some((g) => g.items.some((it) => it.override));
    if (!confirm(hasOverrides ? "Alle Haken und einmaligen Alternativen entfernen?" : "Alle Haken entfernen?")) return;
    await fetch("/api/list", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ template: data.template, reset: true }),
    });
    load();
  }

  // REWE-Shop öffnen und die Zutat dabei abhaken (= erledigt / im Warenkorb).
  // Erst nach dem Klick abhaken: sonst rendert React den „Weiter“-Link schon
  // auf die nächste Zutat um, bevor der Browser ihn öffnet.
  function openedInRewe(it: Item) {
    if (!it.checked) setTimeout(() => toggle(it), 0);
  }

  function openAlt(it: Item) {
    setAlt({
      ingredientId: it.ingredient_id,
      name: it.name,
      neededG: it.needed_g,
      status: it.availability?.status ?? null,
      current: it.rewe ? { title: it.rewe.title, brand: it.rewe.brand } : null,
      override: it.override,
    });
  }

  if (!data) return <div className="py-20 text-center text-muted">Lade…</div>;

  // Nächste offene Zutat in Listenreihenfolge — für „Weiter in REWE“
  const next = data.groups.flatMap((g) => g.items).find((it) => !it.checked);

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold">Einkaufsliste</h1>
        {data.template && (
          <span className="rounded-lg bg-card px-2.5 py-1 text-sm text-muted" title="Nur dieses Template — wechseln im Wochenplan">
            Template {data.template}
          </span>
        )}
        <span className="rounded-lg bg-card px-2.5 py-1 text-sm text-muted">
          {data.checkedCount}/{data.total} abgehakt
        </span>
        {data.rewe.totalCents > 0 && (
          <span className="rounded-lg bg-card px-2.5 py-1 text-sm font-semibold text-accent">
            REWE {euro(data.rewe.totalCents)}
          </span>
        )}
        {data.rewe.unmappedCount > 0 && (
          <Link
            href="/rewe"
            className="rounded-lg border border-line px-2.5 py-1 text-sm text-muted transition hover:text-foreground"
          >
            {data.rewe.unmappedCount} ohne REWE-Zuordnung →
          </Link>
        )}
        <span className="flex-1" />
        {next && (
          <a
            href={next.shop_url}
            target="_blank"
            rel="noreferrer"
            onClick={() => openedInRewe(next)}
            title="Öffnet die nächste offene Zutat im REWE-Shop und hakt sie ab"
            className="max-w-full truncate rounded-lg bg-accent px-3 py-1.5 text-sm font-semibold text-background transition hover:opacity-90"
          >
            🛒 Weiter in REWE: {next.name}
            {packHint(next) && ` · ${packHint(next)}`}
          </a>
        )}
        {(data.checkedCount > 0 || data.groups.some((g) => g.items.some((it) => it.override))) && (
          <button onClick={resetChecks} className="rounded-lg bg-card px-3 py-1.5 text-sm text-muted hover:text-foreground">
            Haken zurücksetzen
          </button>
        )}
        {(data.groups.length > 0 || data.checkedCount > 0) && (
          <button onClick={load} className="rounded-lg bg-card px-3 py-1.5 text-sm text-muted hover:text-foreground">
            Neu laden
          </button>
        )}
      </div>

      {data.total > 0 && (
        <MarketBar
          market={data.rewe.market}
          template={data.template}
          counts={data.rewe.availability.counts}
          lastCheck={data.rewe.availability.lastCheck}
          onChanged={load}
        />
      )}

      {data.total === 0 && (
        <div className="rounded-xl border border-dashed border-line bg-card p-10 text-center text-muted">
          Noch keine Liste — zuerst einen Plan generieren.
        </div>
      )}

      {data.groups.map((g) => (
        <div key={g.category} className="mb-4 rounded-2xl border border-line bg-card">
          <div className="border-b border-line px-4 py-2.5 text-sm font-semibold uppercase tracking-wide text-muted">
            {g.category}
          </div>
          <ul className="divide-y divide-line">
            {g.items.map((it) => (
              <li key={it.ingredient_id} className="flex items-start gap-2 px-3 py-2 sm:items-center sm:gap-3 sm:px-4">
                <input
                  type="checkbox"
                  checked={it.checked}
                  onChange={() => toggle(it)}
                  className="mt-2 h-5 w-5 shrink-0 accent-[var(--accent)] sm:mt-0"
                />
                {it.rewe?.image ? (
                  <button
                    onClick={() => setZoom(it)}
                    title="Bild groß anzeigen"
                    className="h-9 w-9 shrink-0 overflow-hidden rounded-md border border-line bg-white transition hover:border-accent"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={it.rewe.image}
                      alt={it.rewe.title}
                      className="h-full w-full object-contain"
                      onError={(e) => {
                        (e.target as HTMLImageElement).style.display = "none";
                      }}
                    />
                  </button>
                ) : (
                  <span className="h-9 w-9 shrink-0 rounded-md border border-dashed border-line" />
                )}
                {/* Handy: zwei Zeilen (voller Text oben, Menge/Preis/Knöpfe darunter),
                    ab sm: alles in einer Zeile wie bisher */}
                <div className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-3">
                  <span className={`block min-w-0 text-sm sm:flex-1 ${it.checked ? "text-muted line-through" : ""}`}>
                    <span className="block break-words sm:truncate">
                      {it.availability && <AvailBadge status={it.availability.status} checkedAt={it.availability.checkedAt} />}
                      {it.name}
                    </span>
                    {it.rewe && (
                      <a
                        href={it.rewe.url}
                        target="_blank"
                        rel="noreferrer"
                        title={it.override ? `Einmalige Alternative statt: ${it.override.originalTitle ?? "–"}` : undefined}
                        className={`block break-words text-xs hover:text-accent sm:truncate ${
                          isUnavailable(it.availability?.status) ? "text-warn/80" : "text-muted/70"
                        }`}
                      >
                        {it.override && <span className="text-accent">↺ einmalig: </span>}
                        {it.rewe.brand ? `${it.rewe.brand} · ` : ""}
                        {it.rewe.title}
                        {it.rewe.vegan && " 🌱"}
                      </a>
                    )}
                  </span>
                  <div className="mt-1.5 flex items-center gap-2 sm:mt-0 sm:gap-3">
                    <span className="shrink-0 text-sm text-muted sm:text-right">
                      {it.amounts
                        .map((a) => fmtQty(a.qty != null && isCountable(a.unit) ? Math.ceil(a.qty - 1e-9) : a.qty, a.unit))
                        .join(" + ")}
                    </span>
                    {it.rewe?.priceCents != null && (
                      <span className="shrink-0 text-right text-sm font-medium tabular-nums">
                        {it.rewe.packs != null && (
                          // Handy: Packungsanzahl steht schon am 🛒-Knopf
                          <span className="hidden text-xs text-muted sm:inline">
                            {it.rewe.packs}× {euro(it.rewe.priceCents)}
                          </span>
                        )}
                        {it.rewe.costCents != null && (
                          <span className="sm:ml-1">{euro(it.rewe.costCents)}</span>
                        )}
                      </span>
                    )}
                    <span className="flex-1 sm:hidden" />
                    <span className="hidden max-w-40 truncate text-xs text-muted/60 lg:inline" title={it.used_in}>
                      {it.used_in}
                    </span>
                    {(isUnavailable(it.availability?.status) || it.override) && (
                      <button
                        onClick={() => openAlt(it)}
                        title={it.override ? "Einmalige Alternative ändern oder zurücknehmen" : "Alternative im Markt finden"}
                        className={`shrink-0 rounded-lg border px-2 py-1 text-xs font-medium transition ${
                          it.override
                            ? "border-line text-muted hover:text-foreground"
                            : "border-warn/60 text-warn hover:bg-warn/10"
                        }`}
                      >
                        {it.override ? "↺" : "Alternative"}
                      </button>
                    )}
                    <a
                      href={it.shop_url}
                      target="_blank"
                      rel="noreferrer"
                      onClick={() => openedInRewe(it)}
                      title={
                        it.rewe
                          ? `Im REWE-Shop öffnen${packHint(it) ? ` (${packHint(it)} in den Warenkorb)` : ""} und abhaken`
                          : "Im REWE-Shop nach dieser Zutat suchen und abhaken"
                      }
                      className={`shrink-0 rounded-lg border px-2 py-1 text-xs font-medium tabular-nums transition ${
                        it.checked
                          ? "border-line text-muted/60 hover:text-foreground"
                          : "border-accent/50 text-accent hover:bg-accent/10"
                      }`}
                    >
                      🛒{packHint(it) && ` ${packHint(it)}`}
                    </a>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ))}

      {zoom?.rewe?.image && (
        <ImageLightbox
          src={zoom.rewe.image}
          title={zoom.rewe.title}
          brand={zoom.rewe.brand}
          details={[
            zoom.rewe.grammage,
            zoom.rewe.priceCents != null ? euro(zoom.rewe.priceCents) : null,
            zoom.override ? `einmalig statt ${zoom.override.originalTitle ?? "–"}` : null,
          ]}
          href={zoom.rewe.url}
          onClose={() => setZoom(null)}
        />
      )}

      {alt && (
        <AlternativeDialog
          target={alt}
          template={data.template}
          market={data.rewe.market}
          onClose={() => setAlt(null)}
          onDone={load}
        />
      )}
    </div>
  );
}
