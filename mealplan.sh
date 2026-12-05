#!/usr/bin/env bash
# =============================================================================
#  mealplan.sh — App verwalten:  start | stop | restart | update | status | logs
#
#  Mit systemd (Standard auf Debian/Ubuntu-LXC) richtet das Script beim ersten
#  Start automatisch den Dienst "mealplan.service" ein und nutzt ihn danach
#  immer: Die App startet so nach jedem Reboot von selbst und wird nach einem
#  Absturz neu gestartet. Ohne systemd (oder ohne Root/sudo) läuft sie wie
#  bisher per nohup im Hintergrund.
# =============================================================================
set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
SELF="$DIR/$(basename "$0")"
PIDFILE="$DIR/.mealplan.pid"
LOG="$DIR/logs/server.log"
PORT=3100
SERVICE="mealplan"
UNIT_FILE="/etc/systemd/system/$SERVICE.service"
if [ -f "$DIR/.mealplan.env" ]; then
  . "$DIR/.mealplan.env"
fi

log() { echo -e "\e[1;34m[mealplan]\e[0m $*"; }
ok()  { echo -e "\e[1;32m[mealplan]\e[0m $*"; }
warn(){ echo -e "\e[1;33m[mealplan]\e[0m $*"; }

ensure_node() {
  if ! command -v node >/dev/null 2>&1; then
    if [ -x "$HOME/.local/node/bin/node" ]; then
      export PATH="$HOME/.local/node/bin:$PATH"
    else
      warn "Node.js nicht gefunden — bash install.sh ausführen?"
      exit 1
    fi
  fi
}

# Baut neu, wenn sich Code seit dem letzten Build geändert hat (git pull
# ohne Build würde sonst den alten Server weiterlaufen lassen).
build_if_stale() {
  if [ ! -f "$DIR/.next/BUILD_ID" ] || \
     [ -n "$(find "$DIR/src" -type f -newer "$DIR/.next/BUILD_ID" -print -quit 2>/dev/null)" ] || \
     [ ! -d "$DIR/node_modules" ]; then
    warn "Code/Abhängigkeiten geändert — neuer Build (dauert ca. 1 Min) ..."
    ( cd "$DIR" && ensure_node && npm install --no-audit --no-fund && npm run build ) \
      || { warn "Build fehlgeschlagen — Details: npm run build"; return 1; }
    ok "Build abgeschlossen"
  else
    ok "Build aktuell"
  fi
}

# --- systemd ------------------------------------------------------------------

# Root direkt, sonst sudo (nur wenn ohne Passwortabfrage möglich).
SUDO=""
can_admin() {
  if [ "$(id -u)" -eq 0 ]; then SUDO=""; return 0; fi
  if command -v sudo >/dev/null 2>&1 && sudo -n true 2>/dev/null; then SUDO="sudo"; return 0; fi
  return 1
}

has_systemd() {
  [ -d /run/systemd/system ] && command -v systemctl >/dev/null 2>&1
}

unit_content() {
  cat <<EOF
# Automatisch erzeugt von $SELF — Änderungen werden überschrieben.
[Unit]
Description=Mealplan (Next.js, Port $PORT)
After=network-online.target
Wants=network-online.target
StartLimitIntervalSec=300
StartLimitBurst=5

[Service]
Type=simple
User=$(id -un)
Environment=HOME=$HOME
WorkingDirectory=$DIR
ExecStart=$SELF _run
Restart=on-failure
RestartSec=10
TimeoutStartSec=600

[Install]
WantedBy=multi-user.target
EOF
}

# Legt den Dienst an bzw. aktualisiert ihn, falls er fehlt oder veraltet ist.
# Rückgabe 0 = systemd wird verwendet, 1 = Fallback auf nohup.
ensure_service() {
  has_systemd || return 1
  can_admin || return 1
  if [ ! -f "$UNIT_FILE" ] || [ "$(unit_content)" != "$($SUDO cat "$UNIT_FILE")" ]; then
    log "Richte systemd-Dienst $SERVICE.service ein ..."
    unit_content | $SUDO tee "$UNIT_FILE" >/dev/null
    $SUDO systemctl daemon-reload
  fi
  if ! $SUDO systemctl is-enabled --quiet "$SERVICE" 2>/dev/null; then
    $SUDO systemctl enable --quiet "$SERVICE"
    ok "Autostart aktiviert (startet nach jedem Reboot von selbst)"
  fi
  return 0
}

service_active() {
  has_systemd && systemctl is-active --quiet "$SERVICE" 2>/dev/null
}

# --- Prozesse -----------------------------------------------------------------

port_pids() {
  {
    ss -ltnp 2>/dev/null | grep -E "[:.]${PORT}[[:space:]]" \
      | grep -oP 'pid=\K[0-9]+' || true
    # Fallback ohne ss (iproute2 fehlt): Server-Prozesse dieses App-
    # Verzeichnisses (npm start → next start → next-server) über /proc
    app_pids
  } | sort -u
}

app_pids() {
  local d pid cmd
  for d in /proc/[0-9]*; do
    pid="${d#/proc/}"
    [ "$pid" = "$$" ] && continue
    [ "$(readlink "$d/cwd" 2>/dev/null)" = "$DIR" ] || continue
    cmd="$(tr '\0' ' ' < "$d/cmdline" 2>/dev/null)" || continue
    case "$cmd" in
      *"npm start"*|*"next start"*|next-server*|*"/next start"*) echo "$pid" ;;
    esac
  done
}

running_pid() {
  if service_active; then
    systemctl show -p MainPID --value "$SERVICE"
    return 0
  fi
  if [ -f "$PIDFILE" ] && kill -0 "$(cat "$PIDFILE")" 2>/dev/null; then
    cat "$PIDFILE"
    return 0
  fi
  port_pids | head -1 || true
}

wait_ready() {
  for _ in $(seq 1 30); do
    curl -s -o /dev/null "http://127.0.0.1:$PORT/" && { ok "Gestartet (Port $PORT)"; return 0; }
    sleep 1
  done
  warn "Startet noch nicht — Log: ./mealplan.sh logs"
  return 1
}

# Läuft im Vordergrund; wird von systemd über "mealplan.sh _run" aufgerufen.
do_run() {
  ensure_node
  build_if_stale
  mkdir -p "$DIR/logs"
  cd "$DIR"
  exec npm start -- -p "$PORT" >> "$LOG" 2>&1
}

# Beendet alles, was ausserhalb von systemd auf dem Port läuft (z. B. eine
# alte, per nohup gestartete Instanz).
kill_strays() {
  local pids="" p
  if [ -f "$PIDFILE" ] && kill -0 "$(cat "$PIDFILE")" 2>/dev/null; then
    pids="$(cat "$PIDFILE")"
  fi
  for p in $(port_pids); do
    case " $pids " in *" $p "*) ;; *) pids="$pids $p" ;; esac
  done
  pids="${pids# }"
  rm -f "$PIDFILE"
  [ -n "$pids" ] || return 1
  for p in $pids; do kill "$p" 2>/dev/null || true; done
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    [ -z "$(port_pids)" ] && break
    sleep 1
  done
  for p in $(port_pids); do kill -9 "$p" 2>/dev/null || true; done
  sleep 1
  if [ -n "$(port_pids)" ]; then
    warn "Port $PORT ist weiterhin belegt — Start abgebrochen"
    exit 1
  fi
  ok "Gestoppt (PID: $pids)"
}

do_start() {
  if ensure_service; then
    if service_active; then
      ok "Läuft bereits (systemd, PID $(running_pid))"
      return 0
    fi
    kill_strays >/dev/null || true   # alte nohup-Instanz übernehmen
    ensure_node
    build_if_stale                    # im Vordergrund, damit Fehler sichtbar sind
    $SUDO systemctl start "$SERVICE"
    wait_ready
    return
  fi

  # Fallback ohne systemd
  local pid
  if pid="$(running_pid)" && [ -n "$pid" ]; then
    ok "Läuft bereits (PID $pid)"
    return 0
  fi
  ensure_node
  build_if_stale
  mkdir -p "$DIR/logs"
  # Nur der npm-Befehl selbst läuft im Hintergrund (kein Wrapper-Subshell,
  # der die Ausgabe des Aufrufers offen hält) — PID-Datei = npm-Prozess.
  ( cd "$DIR" || exit 1
    nohup npm start -- -p "$PORT" > "$LOG" 2>&1 < /dev/null &
    echo $! > "$PIDFILE" )
  warn "Ohne systemd gestartet — kein Autostart nach Reboot"
  wait_ready
}

do_stop() {
  local stopped=0
  if service_active; then
    can_admin || { warn "Root/sudo nötig, um den Dienst zu stoppen"; exit 1; }
    $SUDO systemctl stop "$SERVICE"
    ok "Gestoppt (systemd)"
    stopped=1
  fi
  if kill_strays; then stopped=1; fi
  [ "$stopped" -eq 1 ] || ok "Läuft nicht"
}

do_status() {
  local pid
  if service_active; then
    ok "Läuft (systemd, PID $(running_pid), Port $PORT)"
  elif pid="$(running_pid)" && [ -n "$pid" ]; then
    ok "Läuft (ohne systemd, PID $pid, Port $PORT)"
  else
    warn "Läuft nicht — ./mealplan.sh start"
  fi
  if has_systemd; then
    if systemctl is-enabled --quiet "$SERVICE" 2>/dev/null; then
      ok "Autostart: aktiv ($SERVICE.service)"
    else
      warn "Autostart: nicht eingerichtet — ./mealplan.sh start richtet ihn ein"
    fi
  fi
}

do_update() {
  # Gleicher Ablauf wie „Aktualisieren“ in der Web-App (Einstellungen):
  # git → Dienst stoppen → npm install + Build → Dienst starten (mit Rollback)
  mkdir -p "$DIR/logs"
  bash "$DIR/update.sh" 2>&1 | tee -a "$DIR/logs/update.log"
}

case "${1:-status}" in
  start)   do_start ;;
  stop)    do_stop ;;
  restart) do_stop; do_start ;;
  update)  do_update ;;
  status)  do_status ;;
  logs)    tail -n 40 "$LOG" 2>/dev/null || echo "Noch kein Log ($LOG)" ;;
  _run)    do_run ;;
  *)
    echo "Verwendung: ./mealplan.sh {start|stop|restart|update|status|logs}"
    echo "  update = neueste Version holen + Build + Neustart (Rollback bei Build-Fehler)"
    exit 1
    ;;
esac
