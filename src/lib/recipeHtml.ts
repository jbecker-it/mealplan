// HTML-Export: ein Rezept als eigenständige Datei mit den Funktionen des
// Kochmodus — läuft ohne App, Server und Internet (CSS und JS eingebettet).
//
// Handy-Vorschauen (iPhone „Dateien“, Androids „HTML-Viewer“) führen kein
// JavaScript aus. Portions-Schnellwahl und Abhaken laufen deshalb nur über
// HTML/CSS: Jede Menge steht für alle wählbaren Portionszahlen fertig in der
// Datei, das CSS zeigt die passende. SCRIPT ergänzt −/+, freie Eingabe und
// „Bildschirm bleibt an“.
import { QUICK_PORTIONS } from "./servings";
import { fmtAmount, fmtQty, unitLabel } from "./units";

export interface ExportRecipe {
  title: string;
  kcal: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  sugar_g: number | null;
  salt_g: number | null;
  tags: string[];
  ingredients: Array<{ name: string; amount: number | null; unit: string | null }>;
  steps: string[];
}

// Farben wie in app/globals.css
const CSS = `
:root {
  --bg: #0e1512; --fg: #e6efe9; --card: #16211b; --card2: #1d2c24;
  --line: #2a3d33; --accent: #4ade80; --muted: #8aa093;
  color-scheme: dark;
}
* { box-sizing: border-box; margin: 0; padding: 0; font: inherit; }
body {
  background: var(--bg); color: var(--fg); font: 1rem/1.5 system-ui, sans-serif;
  -webkit-text-size-adjust: 100%; -webkit-tap-highlight-color: transparent;
}
main { max-width: 42rem; margin: 0 auto; padding: 1.5rem 1rem; }
h1 { font-size: 1.5rem; line-height: 1.25; font-weight: 700; }
h2 { font-size: .875rem; font-weight: 600; text-transform: uppercase; letter-spacing: .025em; color: var(--muted); }
h1, li, .tag { overflow-wrap: anywhere; }
button, label { cursor: pointer; touch-action: manipulation; }

.info { display: flex; flex-wrap: wrap; gap: .25rem; margin-top: .5rem; font-size: .75rem; color: var(--muted); }
.tag { padding: .125rem .5rem; border-radius: .25rem; background: var(--card2); }
#awake { margin-left: auto; }

section { margin-top: 1.25rem; border: 1px solid var(--line); border-radius: 1rem; background: var(--card); }
section > h2 { padding: .625rem 1rem; border-bottom: 1px solid var(--line); }

.portions { padding: 1rem; }
.head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .5rem; margin-bottom: .75rem; }
.stepper:not([hidden]) { display: flex; gap: .75rem; }
.stepper button, .stepper input { height: 2.5rem; border-radius: .5rem; font-size: 1.25rem; font-weight: 700; color: inherit; }
.stepper button { width: 2.5rem; border: 0; background: var(--card2); }
.stepper input { width: 5rem; border: 1px solid var(--line); background: var(--bg); text-align: center; }
.pills { display: flex; flex-wrap: wrap; gap: .375rem; }
.pills label { position: relative; }
.pills input { position: absolute; opacity: 0; }
.pills span {
  display: block; padding: .5rem .75rem; border-radius: .5rem;
  background: var(--card2); color: var(--muted); font-size: .875rem; font-weight: 600;
}
.pills :checked + span { background: var(--accent); color: var(--bg); }
.pills :focus-visible + span { outline: 2px solid var(--accent); outline-offset: 2px; }
.total { margin-top: .75rem; font-size: .75rem; color: var(--muted); }

ul, ol { list-style: none; }
ol { counter-reset: step; }
ol li { counter-increment: step; }
li + li { border-top: 1px solid var(--line); }
li label { display: flex; align-items: center; gap: .75rem; padding: .75rem 1rem; }
ol label { align-items: flex-start; }
.qty { flex: 0 0 7rem; text-align: right; font-size: 1.125rem; font-weight: 700; color: var(--accent); }
[type=checkbox] {
  -webkit-appearance: none; appearance: none; flex: none; display: grid; place-content: center;
  width: 1.25rem; height: 1.25rem; border: 1px solid var(--line); border-radius: .25rem;
  font-size: .875rem; line-height: 1; cursor: pointer;
}
ol [type=checkbox] {
  width: 1.75rem; height: 1.75rem; border: 0; border-radius: 50%;
  background: var(--card2); color: var(--muted); font-weight: 700;
}
ol [type=checkbox]::before { content: counter(step); }
[type=checkbox]:checked { border-color: var(--accent); background: var(--accent); color: var(--bg); }
[type=checkbox]:checked::before { content: "✓"; }
[type=checkbox]:checked ~ span { color: var(--muted); text-decoration: line-through; }

dl { display: grid; grid-template-columns: repeat(auto-fit, minmax(5.5rem, 1fr)); gap: .5rem; padding: 1rem; text-align: center; }
dl div { padding: .5rem; border-radius: .75rem; background: var(--card2); }
dt { font-size: .75rem; color: var(--muted); }
dd { font-weight: 600; }

@media print {
  :root {
    --bg: #fff; --fg: #000; --card: #fff; --card2: #fff;
    --line: #bbb; --accent: #000; --muted: #444;
    color-scheme: light;
  }
  .portions, #awake { display: none; }
  li, dl { break-inside: avoid; }
}
`;

// Läuft in der exportierten Datei. parse/qty sind Kopien von parseAmount/fmtQty
// aus lib/units.ts (die Datei kann nichts importieren) — Änderungen dort hier
// nachziehen.
const SCRIPT = String.raw`
(() => {
  const all = (sel) => document.querySelectorAll(sel);
  const input = document.getElementById("portions");
  const awake = document.getElementById("awake");
  let portions;

  // "1,5", "½", "1 1/2" → Zahl, sonst 0
  const parse = (raw) => {
    const FR = { "½": 0.5, "¼": 0.25, "¾": 0.75, "⅓": 1 / 3, "⅔": 2 / 3, "⅛": 0.125 };
    let s = raw.trim().replace(/\s+/g, " ");
    const extra = FR[s.slice(-1)] || 0;
    if (extra) s = s.slice(0, -1).trim();
    const f = /^(?:(\d+) )?(\d+)\/(\d+)$/.exec(s);
    const n = extra + (f ? Number(f[1] || 0) + f[2] / f[3] : Number(s.replace(",", ".")));
    return n > 0 && Number.isFinite(n) ? n : 0;
  };

  // "250 g", "1½ EL", "3 Zehen"
  const qty = (v, unit, plural) => {
    let num;
    if (unit === "g" || unit === "ml") {
      num = (v >= 10 ? Math.round(v) : Math.round(v * 10) / 10).toLocaleString("de-DE");
    } else {
      const quarters = Math.round(v * 4);
      const whole = Math.floor(quarters / 4);
      const frac = ["", "¼", "½", "¾"][quarters % 4];
      num = (whole || !frac ? whole : "") + frac;
    }
    return (num + " " + (v > 1 ? plural : unit)).trim();
  };

  const show = (n) => {
    portions = n;
    all("[data-amount]").forEach((el) => {
      el.textContent = qty(el.dataset.amount * n, el.dataset.unit, el.dataset.plural);
    });
    all("[data-total]").forEach((el) => {
      el.textContent = Math.round(el.dataset.total * n).toLocaleString("de-DE");
    });
    all("[name=p]").forEach((el) => {
      el.checked = Number(el.value) === n;
    });
  };
  const set = (n) => {
    show(n);
    input.value = String(n).replace(".", ",");
  };

  all("[data-step]").forEach((b) => {
    b.addEventListener("click", () => {
      set(Math.max(0.25, Math.round((portions + Number(b.dataset.step)) * 4) / 4));
    });
  });
  all("[name=p]").forEach((r) => r.addEventListener("change", () => set(Number(r.value))));
  input.addEventListener("input", () => {
    const n = parse(input.value);
    if (n) show(n);
  });
  input.addEventListener("blur", () => set(portions));

  // Nach Neuladen/Zurück stellt der Browser die Eingabe wieder her → Mengen angleichen
  const sync = () => set(parse(input.value) || parse(input.defaultValue));
  addEventListener("pageshow", sync);
  sync();
  document.getElementById("stepper").hidden = false;

  // Bildschirm wach halten (Wake Lock API, wo verfügbar)
  const stayAwake = () => {
    if (!navigator.wakeLock || document.visibilityState !== "visible") return;
    navigator.wakeLock.request("screen").then(
      () => { awake.hidden = false; },
      () => { awake.hidden = true; }
    );
  };
  document.addEventListener("visibilitychange", stayAwake);
  stayAwake();
})();
`;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const num = (n: number) => n.toLocaleString("de-DE", { maximumFractionDigits: 2 });

/** Rezept (Mengen = 1 Portion) als HTML-Dokument; portions = beim Öffnen gewählte Portionen. */
export function recipeHtml(rec: ExportRecipe, portions: number): string {
  const choices = [...new Set([...QUICK_PORTIONS, portions])].sort((a, b) => a - b);

  // Mit der Portionszahl skalierter Text, für jede Auswahl vorab ausgerechnet.
  // data-* sind die Grundwerte, aus denen SCRIPT freie Portionszahlen berechnet.
  const scaled = (data: string, text: (n: number) => string) =>
    `<span class="scaled" ${data}>${choices
      .map((n) => `<span${n === portions ? "" : " hidden"}>${esc(text(n))}</span>`)
      .join("")}</span>`;
  const amount = (value: number, unit: string, plural: string, text: (n: number) => string) =>
    scaled(`data-amount="${value}" data-unit="${esc(unit)}" data-plural="${esc(plural)}"`, text);
  const total = (value: number | null) =>
    scaled(`data-total="${value ?? 0}"`, (n) => Math.round((value ?? 0) * n).toLocaleString("de-DE"));

  const pills = choices.map(
    (n, i) =>
      `<label><input type="radio" name="p" id="p${i}" value="${n}"${n === portions ? " checked" : ""}><span>${num(n)}</span></label>`
  );
  const ingredients = rec.ingredients.map(({ name, amount: a, unit }) => {
    const u = unit || "";
    const qty = a == null ? fmtQty(null, u) : amount(a, u, unitLabel(u, 2), (n) => fmtQty(a * n, u));
    return `<li><label><input type="checkbox"><span class="qty">${qty}</span><span>${esc(name)}</span></label></li>`;
  });
  const steps = rec.steps.map((s) => `<li><label><input type="checkbox"><span>${esc(s)}</span></label></li>`);
  const macros = (
    [
      ["kcal", rec.kcal, ""],
      ["Protein", rec.protein_g, " g"],
      ["KH", rec.carbs_g, " g"],
      ["Fett", rec.fat_g, " g"],
      ["Zucker", rec.sugar_g, " g"],
      ["Salz", rec.salt_g, " g"],
    ] as const
  ).flatMap(([label, v, unit]) => (v == null ? [] : `<div><dt>${label}</dt><dd>${num(v)}${unit}</dd></div>`));

  return `<!DOCTYPE html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#0e1512">
<title>${esc(rec.title)}</title>
<style>${CSS}
/* Schnellwahl ohne JavaScript: Mengen zur gewählten Portionszahl zeigen */
@supports selector(:has(a)) {
  .scaled span { display: none; }
  ${choices.map((_, i) => `body:has(#p${i}:checked) .scaled :nth-child(${i + 1})`).join(",\n  ")} { display: inline; }
}
</style>
</head>
<body>
<main>
<h1>${esc(rec.title)}</h1>
<div class="info">
${rec.tags.map((t) => `<span class="tag">#${esc(t)}</span>`).join("\n")}
<span id="awake" hidden>Bildschirm bleibt an</span>
</div>

<section class="portions">
<div class="head">
<h2>Portionen</h2>
<div class="stepper" id="stepper" hidden>
<button type="button" data-step="-1" aria-label="Weniger">−</button>
<input id="portions" inputmode="decimal" aria-label="Portionen" value="${String(portions).replace(".", ",")}">
<button type="button" data-step="1" aria-label="Mehr">+</button>
</div>
</div>
<div class="pills" role="radiogroup" aria-label="Portionen">
${pills.join("\n")}
</div>
${
  rec.kcal == null
    ? ""
    : `<p class="total">Gesamt: ${total(rec.kcal)} kcal · P ${total(rec.protein_g)} g · KH ${total(rec.carbs_g)} g · F ${total(rec.fat_g)} g</p>`
}
</section>

<section>
<h2>Zutaten für ${amount(1, "Portion", "Portionen", (n) => `${fmtAmount(n, "x")} ${n > 1 ? "Portionen" : "Portion"}`)}</h2>
<ul>
${ingredients.join("\n")}
</ul>
</section>
${steps.length ? `\n<section>\n<h2>Zubereitung</h2>\n<ol>\n${steps.join("\n")}\n</ol>\n</section>\n` : ""}${
    macros.length ? `\n<section>\n<h2>Nährwerte pro Portion</h2>\n<dl>\n${macros.join("\n")}\n</dl>\n</section>\n` : ""
  }</main>
<script>${SCRIPT}</script>
</body>
</html>
`;
}

/** Rezept als HTML-Datei herunterladen (nur im Browser). */
export function downloadRecipeHtml(rec: ExportRecipe, portions: number): void {
  const url = URL.createObjectURL(new Blob([recipeHtml(rec, portions)], { type: "text/html" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${rec.title.replace(/[\\/:*?"<>|]+/g, "-")}.html`;
  a.click();
  // Nicht sofort freigeben: Safari lädt erst nach dem Klick
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
