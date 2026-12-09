# Statische Demo (GitHub Pages)

Die echte Oberfläche der App als reine HTML/JS-Seite — ohne Server,
Daten per Passwort geschützt. Zum Herzeigen (z. B. für den Fitness-Coach):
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

## Daten und Passwort

Die Demo zeigt echte Datensätze aus einem DB-Export — **verschlüsselt**.
Beim Öffnen fragt die Seite nach dem Passwort und entschlüsselt die Daten im
Browser (AES-256-GCM, Schlüssel per PBKDF2-SHA256 mit 600 000 Runden). Ohne
Passwort ist `demo/demo.db.enc` nur Datensalat. Das Passwort steht nirgends
im Repo. Nach dem Entsperren merkt sich der Browser die Daten auf diesem Gerät,
bis „Zurücksetzen“ getippt wird.

Daten aktualisieren:

1. In der App: Einstellungen → **Backup herunterladen**
2. Verschlüsseln (fragt nach dem Passwort, Eingabe unsichtbar):
   ```bash
   node demo/encrypt-db.mjs ~/Downloads/mealplan-backup-….db
   ```
   Schreibt `demo/data/demo.db.enc` + `demo/data/recipe-ids.txt`. Beim
   Verschlüsseln werden Passwort-Hash, Sessions und Abhak-Status der
   Einkaufsliste entfernt; ohne Plan wird einer generiert.
3. Beide Dateien committen, Push auf `main` → der Workflow veröffentlicht.

Den Export selbst **nie** committen (`demo/data/*.db` ist ignoriert). Ein
anderes Passwort = einfach mit dem neuen Passwort neu verschlüsseln.

Ohne `demo.db.enc` startet die Demo ohne Passwort mit den Seed-Daten der App.
Zum lokalen Testen mit einem unverschlüsselten Export:
`DEMO_DB=~/Downloads/mealplan.db bash demo/build.sh` (nicht veröffentlichen).

## Lokal bauen und ansehen

```bash
bash demo/build.sh                          # demo/data/demo.db.enc bzw. Seed-Daten
cd out && mkdir -p ../.demo-serve && ln -sfn "$PWD" ../.demo-serve/mealplan \
  && python3 -m http.server -d ../.demo-serve 8080   # → http://localhost:8080/mealplan/
```

Ohne Unterpfad (eigene Domain): `MP_BASE_PATH= bash demo/build.sh`.
