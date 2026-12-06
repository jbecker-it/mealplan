#!/usr/bin/env bash
# =============================================================================
#  update.sh — Mealplan aktualisieren (git → npm install → Build → Neustart)
#
#  Wird von der Web-App (Einstellungen → Aktualisierungen) im Hintergrund
#  gestartet, kann aber auch direkt laufen:  ./mealplan.sh update
#
#  Ablauf:
#    1. Neueste Version holen (git fetch + Fast-Forward auf den Upstream)
#    2. Server stoppen (mit systemd: systemctl stop mealplan — über
#       mealplan.sh, damit Restart=on-failure nicht dazwischenfunkt)
#    3. Abhängigkeiten (npm install) + Build (npm run build)
#    4. Server starten
#  Schlägt Schritt 3 fehl, wird automatisch auf den alten Stand
#  zurückgesetzt, neu gebaut und der Server wieder gestartet.
#
#  Fortschritt: data/update-status.json   Log: logs/update.log
# =============================================================================
set -uo pipefail

# Gesamten Ablauf in eine Funktion packen: bash liest sie komplett ein,
# BEVOR sie ausgeführt wird — ein git-Update dieser Datei während des
# Laufs kann so nichts durcheinanderbringen.
main() {
  local DIR STATUS OLD NEW UPSTREAM STARTED
  DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  STATUS="$DIR/data/update-status.json"
  mkdir -p "$DIR/data" "$DIR/logs"
  cd "$DIR" || exit 1

  # Umgebung des laufenden Servers (NODE_ENV=production o. ä.) nicht
  # übernehmen — sonst installiert npm keine devDependencies und der
  # Build schlägt fehl.
  unset NODE_ENV
  while IFS= read -r v; do unset "$v"; done < <(env | sed -n 's/^\(\(npm_\|__NEXT\|NEXT_\|TURBOPACK\)[A-Za-z0-9_]*\)=.*/\1/p')
  if ! command -v node >/dev/null 2>&1 && [ -x "$HOME/.local/node/bin/node" ]; then
    export PATH="$HOME/.local/node/bin:$PATH"
  fi

  STARTED="$(date -Iseconds)"
  OLD="$(git rev-parse HEAD 2>/dev/null || echo "")"
  NEW=""

  json_str() { local s="${1//\\/\\\\}"; s="${s//\"/\\\"}"; s="${s//$'\n'/ }"; printf '"%s"' "$s"; }
  # status STATE STEP MESSAGE
  status() {
    local fin="null"
    [ "$1" != "running" ] && fin="$(json_str "$(date -Iseconds)")"
    printf '{"state":%s,"step":%s,"message":%s,"from":%s,"to":%s,"pid":%s,"startedAt":%s,"finishedAt":%s}\n' \
      "$(json_str "$1")" "$(json_str "$2")" "$(json_str "$3")" \
      "$(json_str "$OLD")" "$(json_str "$NEW")" "$$" \
      "$(json_str "$STARTED")" "$fin" > "$STATUS.tmp" && mv "$STATUS.tmp" "$STATUS"
    echo "[update $(date '+%F %T')] $1 · $2 · $3"
  }

  # npm install nur, wenn sich Abhängigkeiten geändert haben (oder fehlen)
  deps_changed() {
    [ ! -d "$DIR/node_modules" ] || ! git diff --quiet "$OLD" "$NEW" -- package.json package-lock.json
  }
  build() {
    if deps_changed; then npm install --no-audit --no-fund || return 1; fi
    npm run build
  }

  # Sicherung: Läuft dieses Script selbst im Dienst mealplan.service, würde
  # „systemctl stop“ es mitten im Update beenden. (Die Web-App startet es
  # deshalb per systemd-run als eigene Unit.)
  if grep -qE '/mealplan\.service$' /proc/self/cgroup 2>/dev/null; then
    status failed fetch "Update läuft im Dienst mealplan.service und würde sich beim Neustart selbst beenden — bitte im Terminal: ./mealplan.sh update"
    return 1
  fi

  status running fetch "Neueste Version wird geladen …"
  [ -n "$OLD" ] || { status failed fetch "Kein Git-Repository — Update nicht möglich."; return 1; }

  UPSTREAM="$(git rev-parse --abbrev-ref --symbolic-full-name '@{upstream}' 2>/dev/null || echo origin/main)"
  if ! git fetch --quiet "${UPSTREAM%%/*}" "${UPSTREAM#*/}"; then
    status failed fetch "git fetch fehlgeschlagen (Netzwerk?) — nichts geändert."
    return 1
  fi
  NEW="$(git rev-parse "$UPSTREAM")"

  if [ "$OLD" = "$NEW" ]; then
    status done finished "Bereits auf dem neuesten Stand."
    return 0
  fi

  # package-lock.json wird von npm install lokal verändert — Upstream gewinnt.
  git checkout -- package-lock.json 2>/dev/null || true
  if ! git merge --ff-only --quiet "$NEW"; then
    NEW=""
    status failed pull "Update konnte nicht übernommen werden (lokale Änderungen?) — nichts geändert, der Server läuft weiter."
    return 1
  fi

  status running stop "Server wird gestoppt …"
  if ! bash "$DIR/mealplan.sh" stop; then
    git reset --hard --quiet "$OLD"
    NEW=""
    status failed stop "Server konnte nicht gestoppt werden — nichts geändert, die alte Version läuft weiter."
    return 1
  fi

  status running build "Abhängigkeiten + Build (dauert ca. 1–2 Min) …"
  # Bisherigen Build aufheben: Bei einem Fehler wird er unverändert wieder
  # eingesetzt — ohne Neu-Build (der z. B. ohne Internet ebenso scheitern
  # würde und den Server sonst gar nicht mehr hochkommen ließe).
  rm -rf "$DIR/.next.prev"
  [ -d "$DIR/.next" ] && mv "$DIR/.next" "$DIR/.next.prev"
  if ! build; then
    status running rollback "Build fehlgeschlagen — alter Stand wird wiederhergestellt …"
    local had_deps=0
    deps_changed && had_deps=1
    git reset --hard --quiet "$OLD"
    if [ -d "$DIR/.next.prev" ]; then
      rm -rf "$DIR/.next"
      mv "$DIR/.next.prev" "$DIR/.next"
      # Alter Build passt zum alten Code — nicht als veraltet neu bauen
      touch "$DIR/.next/BUILD_ID"
      [ "$had_deps" -eq 1 ] && { npm install --no-audit --no-fund || true; }
    else
      npm install --no-audit --no-fund && npm run build || true
    fi
    bash "$DIR/mealplan.sh" start
    NEW=""
    status failed build "Build der neuen Version fehlgeschlagen — alte Version wurde wiederhergestellt. Details: logs/update.log"
    return 1
  fi
  rm -rf "$DIR/.next.prev"

  status running start "Server wird gestartet …"
  if ! bash "$DIR/mealplan.sh" start; then
    status failed start "Server konnte nicht gestartet werden — Details: logs/server.log"
    return 1
  fi

  status done finished "Update installiert."
  return 0
}

main "$@"
exit $?
