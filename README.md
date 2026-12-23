# Mealplan — Meal-Prep-Planer

Web-App zum Planen der Meal-Prep-Woche: Rezepte mit Makros pro Portion,
intelligente Rezept-Kombination für zwei Personen, Einkaufsliste mit
Zutaten-Deduplizierung. Läuft als einzelner Node-Prozess auf einem LXC —
kein Docker, kein Root.

**Demo zum Ausprobieren (ohne Installation):**
https://jbecker-it.github.io/mealplan/ — läuft komplett im Browser,
Details und eigene Daten: [demo/README.md](demo/README.md)

## Installation (2 Befehle)

```bash
git clone https://github.com/jbecker-it/mealplan.git
cd mealplan && bash install.sh
```

Der Installer richtet automatisch ein: curl, python3 und Node.js
(neueste LTS, bei Problemen Fallback auf ältere Versionen), fehlende
System-Bibliotheken (z. B. `libatomic1`) und Build-Tools — per `apt`, wenn
als Root ausgeführt; ohne Root wird mit klarer Anleitung abgebrochen.
Danach installiert er die Abhängigkeiten, baut die App und startet den
Server auf **Port 3100**.

Danach: Browser öffnen → `http://<server-ip>:3100` → beim ersten Start das
App-Passwort wählen (einmalig, im Browser — kein Terminal-Input nötig).
Fertig.

## Aktualisieren

**In der Web-App:** Mehr → **Einstellungen → Aktualisierungen** →
„Nach Updates suchen“. Gibt es eine neue Version, werden die Änderungen
aufgelistet; „Jetzt aktualisieren“ installiert sie:

1. Datenbank wird automatisch gesichert (`data/backups/pre-update-….db`)
2. Neueste Version wird geholt (`git fetch` + Fast-Forward)
3. Server stoppt, `npm install` + Build laufen, Server startet neu

Die App ist dabei ca. 1–2 Minuten nicht erreichbar — die Seite wartet
von selbst und meldet „Update installiert“, sobald die neue Version läuft.
Scheitert der Build, wird automatisch der alte Stand wiederhergestellt und
wieder gestartet (Fehlermeldung + Log direkt in den Einstellungen).
Fortschritt: `data/update-status.json`, Log: `logs/update.log`.

Läuft die App als systemd-Dienst (`mealplan.service`), startet die Web-App
das Update per `systemd-run` als eigene, kurzlebige Unit
(`mealplan-update-…`) — so beendet `systemctl stop mealplan` nicht das
Update selbst, und der Dienst wird sauber über systemd gestoppt und
gestartet. Dafür muss der Dienst als Root laufen (oder `sudo` ohne Passwort
erlaubt sein); sonst zeigt die Seite einen Hinweis und das Update geht per
`./mealplan.sh update` im Terminal.

Gesperrt ist die Installation per Web, wenn lokal Dateien im Repo geändert
wurden oder eigene Commits existieren (dann bitte manuell bereinigen) oder
die App per `npm run dev` läuft.

**Im Terminal** (gleicher Ablauf):

```bash
./mealplan.sh update
```

Alternativ wie bisher: `git pull && bash install.sh`.

## Alltag

```bash
./mealplan.sh status     # läuft sie?
./mealplan.sh stop       # stoppen
./mealplan.sh start      # starten
./mealplan.sh restart    # neu starten
./mealplan.sh update     # neueste Version holen, bauen, neu starten
./mealplan.sh logs       # letztes Log
```

Mit systemd (Standard im Debian/Ubuntu-LXC) richtet `mealplan.sh start`
beim ersten Mal automatisch den Dienst `mealplan.service` ein und nutzt
ihn danach für start/stop/restart: Die App startet nach jedem Reboot von
selbst und wird nach einem Absturz neu gestartet. Ohne systemd läuft sie
wie bisher per `nohup` (dann ohne Autostart).

## Funktionen

- **Zwei Profile** mit getrennten Makro-Zielen (kcal / Protein / KH / Fett)
  und pro-Slot kcal-Anteilen (Frühstück / Mittag / Abend / Snack)
- **Rezepte** per Text-Import (Makros, Zutaten, Zubereitung) oder
  manuell — mit Tags, Favoriten und **Kategorien**
  (Frühstück / Mittag / Abend / Snack — je Rezept wählbar, Default: alle)
- **Archiv**: „Archivieren“ löscht ein Rezept nicht, es wird nur nicht mehr
  eingeplant. Rezepte → Filter **„🗄 Archiv“** zeigt alle archivierten Rezepte
  (mit Zutaten, Zubereitung und Kochmodus); „Wiederherstellen“ holt eines
  zurück in die Rezeptliste
- **Wochenplan 2×2**: Template A und B, dauerhaft (unabhängig von der
  Kalenderwoche) — gleiche Rezepte an jedem Wochentag, frei umschaltbar.
  „Neu generieren“ betrifft nur das aktive Template; vorher wird der alte
  Stand im **Verlauf** gesichert und ist als A oder B wiederherstellbar
- **Mahlzeit fixieren**: Schloss-Symbol neben „Kochen“ antippen — beim
  „Neu generieren“ bleibt das Rezept dieses Slots erhalten, nur die Portion
  darf der Optimizer anpassen (z. B. Frühstück behalten, Rest neu würfeln).
  Gemeinsames Mittag-/Abendessen wird für beide Profile fixiert. Austauschen
  und Portion ändern bleiben von Hand möglich; der Verlauf merkt sich die
  Fixierung mit
- **Kochmodus**: Rezept auf beliebig viele Portionen hochrechnen
  (Mengen im Rezept = 1 Portion), Zutaten/Schritte abhaken
- **Rezept exportieren**: „Exportieren“ im Rezept oder im Kochmodus speichert es
  als einzelne HTML-Datei zum Weitergeben — Portionen wählen und abhaken wie im
  Kochmodus, ohne App, Login und Internet. Beim Export aus dem Kochmodus ist die
  dort gewählte Portionszahl voreingestellt. Schnellwahl (1, 2, 3 …) und Abhaken
  funktionieren auch ohne JavaScript (z. B. Datei-Vorschau am Handy), −/+ und
  freie Eingabe nur im Browser
- **Rezept für eine Person ausschließen**: Im Rezept unter „Ausschließen für“
  das Profil antippen (z. B. „Partnerin“) — das Rezept wird dieser Person nie
  eingeplant, auch nicht als gemeinsames Mittag-/Abendessen, und taucht in
  ihren Austausch-Vorschlägen nicht auf. Rezeptliste: 🚫-Markierung und
  Filter „Für …“. Steht ein ausgeschlossenes Rezept noch im Plan, zeigt der
  Wochenplan „⚠ ausgeschlossen“
- **Tags**: direkt im Rezept vergeben, in der Rezeptliste filtern,
  pro Profil ein-/ausschließen
- **Einheiten**: g, ml, EL, TL, Stück, Prise, Bund, Zehe … — EL/TL werden
  auf der Einkaufsliste pro Zutat in g/ml umgerechnet („1 EL = x g“)
- Pro Slot wählbar: **gemeinsam** (eine Portion geteilt) oder
  **getrennt** (jeder eigene Rezeptvorschlag)
- Portionsgrößen: 0.5 / 1 / 1.5 — keine freie Skalierung
- **Einkaufsliste** aus dem Plan, Zutaten als einzigartige Entitäten
  (Kein Doppelzählen durch Alias-Auflösung)
- **Zutaten-Kategorien** direkt in der Zutatenliste per Dropdown ändern
  (ohne „Bearbeiten“). **„Mit REWE sortieren“** schlägt für jede Zutat die
  Abteilung deines REWE-Markts vor (Kategorienbaum des Markts + Top-Treffer
  der Produktsuche) — übernommen wird nur, was du abhakst
- **REWE-Warenkorb füllen**: Jede Zutat auf der Einkaufsliste hat einen
  🛒-Knopf zur REWE-Produktseite (ohne Zuordnung: zur REWE-Suche), inkl.
  Packungsanzahl. „Weiter in REWE“ öffnet immer die nächste offene Zutat und
  hakt sie ab — so tippt man sich in ein paar Minuten durch die Liste.
  (REWE bietet keine öffentliche Schnittstelle, um den Warenkorb direkt zu
  befüllen; in den Warenkorb legt man im Shop selbst.)
- **Verfügbarkeit prüfen**: Oben auf der Einkaufsliste den REWE-Markt wählen
  (früher genutzte Märkte im Dropdown, „Anderen Markt suchen …“ für neue) und
  „Verfügbarkeit prüfen“ tippen. Jede Zutat bekommt ✓ (im Markt gelistet)
  oder ⚠ (nicht gelistet bzw. ohne Zuordnung: Suche findet nichts). Beim
  Marktwechsel wird automatisch geprüft. Hinweis: geprüft wird das
  **Online-Sortiment** des Markts (Abholung/Lieferung), nicht der echte
  Regalbestand — den liefert die REWE-Schnittstelle nicht.
- **Alternative finden**: Bei ⚠ öffnet „Alternative“ (Handy: ⇄) die Suche im
  gewählten Markt, inkl. Packungsanzahl und Kosten für den Bedarf.
  „Nur diesmal“ gilt nur für diese Einkaufsliste (↺ in der Zeile, „Zurück
  zum Original“ im Dialog; „Haken zurücksetzen“ entfernt sie ebenfalls) —
  die feste Zuordnung bleibt. „Dauerhaft“ ändert die Zuordnung der Zutat.
- **Am Handy** zeigt die Einkaufsliste Zutat und REWE-Produkt in voller
  Länge (zweizeilig: Text oben, Menge/Preis/Knöpfe darunter). Ein Tipp auf
  das **Produktbild** öffnet es groß (auch im Alternativen-Dialog) —
  Schließen per Tippen, ✕ oder Esc.
- „Preise aktualisieren“ übernimmt nicht mehr still ein anderes Produkt, wenn
  das zugeordnete im Markt fehlt — es wird als „nicht gelistet“ gemeldet.
- Ein gemeinsames App-Passwort (1 Haushalt), Server-Sessions

## Rezept-Format (Text-Import)

```
# Kokos-Curry mit Reis
Makros: 640 kcal | 30 g Protein | 70 g KH | 25 g Fett
Slot: Mittag, Abend          ← optional, Default: Frühstück, Mittag, Abend, Snack
Tags: schnell, vegan
Zutaten:
- 200 g Reis
- 400 g Kokosmilch
- 1 1/2 EL Sojasoße       ← Brüche, ½, 1,5, kg/l werden umgerechnet
- 2 Zwiebeln              ← ohne Einheit = Stück
Zubereitung:
1. Reis kochen.
2. Curry anrühren.
```

In der Vorschau wird jede Zutat einer Zutat-Entität zugeordnet. Nicht
erkannte („Neue Entität“) und unsichere Zeilen („Vorschlag prüfen“, dort
stehen Rezept-Name und Vorschlag nebeneinander) lassen sich über eine
**durchsuchbare Auswahlliste** einer bestehenden Zutat zuordnen
(Suche nach Name, Alias oder Kategorie; ↑/↓ + Enter). Die Zuordnung gilt
für alle gleichnamigen Zeilen des Imports; optional wird der importierte
Name als **Alias** gemerkt und beim nächsten Import automatisch erkannt.
Bereits erkannte Zutaten lassen sich per „ändern“ umhängen.

## Daten & Backup

Alle Daten (Rezepte, Profile, Plan, Einkaufsliste, Auth) liegen in einer
einzigen SQLite-Datei:

```
data/mealplan.db
```

**Backup = diese eine Datei kopieren** (am besten während die App gestoppt
ist: `./mealplan.sh stop` → Datei kopieren → `start`).
Bei einem Umzug: Datei auf dem neuen System an denselben Ort legen,
fertig — der Rest ist im Git-Repo.

## Betrieb

- Node.js ≥ 20 (Installer besorgt es bei Bedarf)
- Port 3100 (via `MP_PORT=8080 bash install.sh` änderbar)
- Logs: `logs/server.log`
- Kein Root, kein Docker, keine Systemdienste nötig

## Auf dem Handy

Die Oberfläche ist für Handys optimiert (Hoch- und Querformat): unten eine Tab-Leiste (Plan,
Liste, Rezepte, REWE, Mehr), oben nur eine schmale Kopfzeile.

**Als App auf den Startbildschirm** (Android/Chrome): Seite öffnen →
Menü ⋮ → „Zum Startbildschirm hinzufügen“ bzw. „App installieren“.
iPhone/Safari: Teilen → „Zum Home-Bildschirm“.

Hinweis: Damit die App im Vollbild (ohne Browserleiste) startet und der
Kochmodus das Display wach hält, braucht der Browser **HTTPS**. Über
`http://<server-ip>:3100` legt Chrome nur eine Verknüpfung an. HTTPS im
Heimnetz z. B. per Reverse-Proxy (Caddy) oder `tailscale serve`.
