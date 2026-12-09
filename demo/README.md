# Statische Demo (GitHub Pages)

Die echte Oberfläche der App als reine HTML/JS-Seite — ohne Server, ohne
Login. Zum Herzeigen (z. B. für den Fitness-Coach):
**https://jbecker-it.github.io/mealplan/**

## Wie funktioniert das?

- `next build` mit `MP_DEMO=1` erzeugt einen statischen Export (`out/`).
- Die API-Routen (`src/app/api/**/route.ts`) werden **unverändert** per
  esbuild zu `out/demo/backend.js` gebündelt und laufen im Browser:
  `better-sqlite3` wird durch [sql.js](https://sql.js.org) (SQLite als
  WebAssembly) ersetzt, `next/server`, Auth und Dateisystem durch kleine
  Shims (`demo/backend/`). `src/app/DemoBoot.tsx` leitet alle
  `fetch("/api/…")`-Aufrufe dorthin um.
- Die REWE-Python-Brücke wird durch `demo/backend/demo-bridge.ts` ersetzt:
  Suche, Verfügbarkeit, Preise und Angebote kommen aus dem Produkt-Cache der
  Datenbank (`rewe_product`). Live-Abfragen bei REWE gibt es in der Demo nicht.
- Änderungen (Plan generieren, Rezepte, Abhaken …) speichert der Browser in
  IndexedDB. „Zurücksetzen“ im gelben Balken lädt die Demo-Daten neu.
- Nicht verfügbar: Updates, Backup, Restore (brauchen den Server).

## Eigene Daten verwenden

Ohne eigene Datenbank startet die Demo mit den Seed-Daten der App
(12 Rezepte, ein vorab generierter Plan). Für echte Datensätze:

1. In der App: Einstellungen → **Backup herunterladen** (`mealplan-….db`)
2. Datei als `demo/data/mealplan.db` ins Repo legen und committen
3. Push auf `main` → der Workflow baut und veröffentlicht die Demo

Beim Build werden Passwort-Hash und Sessions entfernt. **Achtung:** Repo und
Pages-Seite sind öffentlich — alles andere in der Datenbank (Rezepte,
Profilnamen und Makro-Ziele, REWE-Markt, Plan) ist danach für jeden sichtbar.

## Lokal bauen und ansehen

```bash
bash demo/build.sh                          # Seed-Daten bzw. demo/data/mealplan.db
DEMO_DB=~/Downloads/mealplan.db bash demo/build.sh   # anderer Export
cd out && mkdir -p ../.demo-serve && ln -sfn "$PWD" ../.demo-serve/mealplan \
  && python3 -m http.server -d ../.demo-serve 8080   # → http://localhost:8080/mealplan/
```

Ohne Unterpfad (eigene Domain): `MP_BASE_PATH= bash demo/build.sh`.
