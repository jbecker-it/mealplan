"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";

export interface IngOption {
  id: number;
  name: string;
  category?: string;
  aliases?: string[];
}

// Vergleich ohne Groß/Klein und Umlaut-Varianten („Möhre“ ≈ „moehre“ ≈ „mohre“)
function fold(s: string): string {
  return s
    .toLocaleLowerCase("de-DE")
    .replace(/ä/g, "a")
    .replace(/ö/g, "o")
    .replace(/ü/g, "u")
    .replace(/ß/g, "ss")
    .replace(/ae/g, "a")
    .replace(/oe/g, "o")
    .replace(/ue/g, "u")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim();
}

const MAX_SHOWN = 60;

/**
 * Durchsuchbare Drop-down-Liste aller Zutat-Entitäten.
 * Tippen filtert (Name, Alias, Kategorie); ↑/↓ + Enter wählt, Esc schließt.
 * Ohne Suchbegriff stehen Zutaten oben, die ein Wort mit `hint` teilen.
 */
export default function IngredientPicker({
  options,
  hint,
  onPick,
  autoFocus,
  placeholder = "Bestehende Zutat suchen…",
}: {
  options: IngOption[];
  hint?: string;
  onPick: (o: IngOption) => void;
  autoFocus?: boolean;
  placeholder?: string;
}) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listId = useId();

  useEffect(() => {
    if (autoFocus) {
      inputRef.current?.focus();
      setOpen(true);
    }
  }, [autoFocus]);

  const results = useMemo(() => {
    const fq = fold(q);
    if (!fq) {
      const words = fold(hint ?? "")
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 3);
      const scored = options.map((o) => {
        const fn = fold(o.name);
        const hit = words.some((w) => fn.includes(w) || (fn.length >= 3 && w.includes(fn)));
        return { o, s: hit ? 0 : 1 };
      });
      return scored
        .sort((a, b) => a.s - b.s || a.o.name.localeCompare(b.o.name, "de"))
        .map((x) => ({ o: x.o, via: undefined as string | undefined }));
    }
    const out: Array<{ o: IngOption; s: number; via?: string }> = [];
    for (const o of options) {
      const fn = fold(o.name);
      let s = Infinity;
      let via: string | undefined;
      if (fn === fq) s = 0;
      else if (fn.startsWith(fq)) s = 1;
      else if (fn.split(/[^a-z0-9]+/).some((w) => w.startsWith(fq))) s = 2;
      else if (fn.includes(fq)) s = 3;
      else {
        const al = o.aliases?.find((a) => fold(a).includes(fq));
        if (al) {
          s = 4;
          via = al;
        } else if (o.category && fold(o.category).includes(fq)) s = 5;
      }
      if (s < Infinity) out.push({ o, s, via });
    }
    return out.sort((a, b) => a.s - b.s || a.o.name.localeCompare(b.o.name, "de"));
  }, [q, hint, options]);

  const shown = results.slice(0, MAX_SHOWN);

  useEffect(() => setActive(0), [q]);

  useEffect(() => {
    if (!open) return;
    const el = listRef.current?.children[active] as HTMLElement | undefined;
    el?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  function pick(o: IngOption) {
    onPick(o);
    setQ("");
    setOpen(false);
  }

  function onKey(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((a) => Math.min(a + 1, shown.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter") {
      if (open && shown[active]) {
        e.preventDefault();
        pick(shown[active].o);
      }
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  }

  return (
    <div className="relative w-full sm:w-64">
      <input
        ref={inputRef}
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKey}
        placeholder={placeholder}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        className="w-full rounded border border-line bg-background px-2 py-1 text-xs outline-none focus:border-accent"
      />
      {open && (
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          className="absolute left-0 right-0 z-30 mt-1 max-h-64 overflow-y-auto rounded-lg border border-line bg-card2 py-1 text-sm shadow-xl"
        >
          {shown.length === 0 && (
            <li className="px-3 py-2 text-xs text-muted">
              {options.length === 0 ? "Zutaten werden geladen…" : "Keine Zutat gefunden"}
            </li>
          )}
          {shown.map(({ o, via }, i) => (
            <li
              key={o.id}
              role="option"
              aria-selected={i === active}
              // mousedown statt click: sonst schließt onBlur die Liste vor dem Klick
              onMouseDown={(e) => {
                e.preventDefault();
                pick(o);
              }}
              onMouseEnter={() => setActive(i)}
              className={`flex cursor-pointer items-baseline gap-2 px-3 py-1.5 ${i === active ? "bg-accent/20" : ""}`}
            >
              <span className="flex-1 truncate">
                {o.name}
                {via && <span className="ml-1 text-xs text-muted">(Alias „{via}“)</span>}
              </span>
              {o.category && <span className="shrink-0 text-[10px] text-muted">{o.category}</span>}
            </li>
          ))}
          {results.length > MAX_SHOWN && (
            <li className="px-3 py-1 text-[10px] text-muted">
              … {results.length - MAX_SHOWN} weitere — Suchbegriff verfeinern
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
