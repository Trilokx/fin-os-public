#!/usr/bin/env bash
# Fin OS on the macOS host: start, build and deploy, the daily chain and the watchdog.
#
#   mac/finos.sh start    Docker en de containers starten (doet niets als ze al draaien)
#   mac/finos.sh stop     De containers stoppen
#   mac/finos.sh status   Draait alles en antwoorden Actual en de app?
#   mac/finos.sh bouw     Controleren, testen, bouwen en uitrollen
#   mac/finos.sh sync     De keten: bank-sync, koppelen, export, werkboek, back-up, controles
#   mac/finos.sh bewaak   Start opnieuw als de app niet antwoordt (voor launchd, elke 5 minuten)
#   mac/finos.sh bankkoppeling voor|na [--schrijf]
#                         Checks around renewing bank consent (docs/OPERATIONS.md)
#
# Logs: _audit/mac-keten.log (elke run) en _audit/keten-fouten.log (alleen mislukte runs).
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export PATH="/opt/homebrew/bin:/usr/local/bin:/Applications/Docker.app/Contents/Resources/bin:$PATH"
COMPOSE=(docker compose -f "$ROOT/actual/docker-compose.yml")
LOG="$ROOT/_audit/mac-keten.log"
PY="$ROOT/.venv/bin/python"

log() { printf '%s | %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*" | tee -a "$LOG"; }

psu_ip() {
  if [ -n "${FINOS_PSU_IP_ADDRESS:-}" ]; then echo "$FINOS_PSU_IP_ADDRESS"; return; fi
  local ip
  ip="$(curl -fsS --max-time 10 https://api.ipify.org)" || return 1
  [[ "$ip" =~ ^[0-9a-fA-F.:]+$ ]] || return 1
  echo "$ip"
}

docker_klaar() {
  local i
  for i in $(seq 1 60); do
    docker info >/dev/null 2>&1 && return 0
    [ "$i" = 1 ] && open -ga Docker 2>/dev/null
    sleep 5
  done
  log "Docker start niet"
  return 1
}

compose() {
  local ip
  ip="$(psu_ip)" || { log "Geen publiek IP-adres (nodig voor de bankkoppeling)"; return 1; }
  FINOS_PSU_IP_ADDRESS="$ip" "${COMPOSE[@]}" "$@"
}

antwoordt() { curl -fsk --max-time 10 -o /dev/null "$1"; }

start() {
  docker_klaar || return 1
  compose up -d || return 1
  local i
  for i in $(seq 1 36); do antwoordt https://localhost:5006/ && return 0; sleep 5; done
  log "Actual antwoordt niet na starten"
  return 1
}

status() {
  local fout=0
  if antwoordt https://localhost:5006/; then echo "Actual: bereikbaar"; else echo "Actual: NIET bereikbaar"; fout=1; fi
  if antwoordt https://localhost:5010/api/gezond; then echo "App: bereikbaar"; else echo "App: NIET bereikbaar"; fout=1; fi
  docker ps --format '{{.Names}}: {{.Status}}' | grep finos- || true
  return $fout
}

bouw() {
  set -e
  cd "$ROOT/app"
  npm ci --no-audit --no-fund
  npm run lint
  npm run typecheck
  npm test
  npm run build --workspace @finos/frontend
  docker_klaar
  compose build app_server
  compose up -d
  docker restart finos-actual-proxy >/dev/null
  set +e
  echo "De app staat op https://localhost:5010/"
}

# Een stap van de keten. Zonder 'altijd' wordt hij overgeslagen als een eerdere stap faalde;
# met 'altijd' draait hij juist dan ook (status, back-up en controles moeten een storing tonen).
KETEN_FOUT=0
MISLUKT=()
stap() {
  local naam="$1" altijd="$2"; shift 2
  if [ "$altijd" != altijd ] && [ "$KETEN_FOUT" != 0 ]; then return; fi
  local begin code
  begin=$(date +%s)
  "$@" >>"$LOG" 2>&1
  code=$?
  if [ "$code" != 0 ]; then
    MISLUKT+=("$naam=$code")
    [ "$KETEN_FOUT" = 0 ] && KETEN_FOUT=$code
    log "stap $naam faalde ($code)"
  else
    log "stap $naam ok ($(( $(date +%s) - begin ))s)"
  fi
}

node_met_env() {
  # De waarden uit actual/.env, de lokale API-cache en het eigen certificaat.
  (
    set -a
    # shellcheck disable=SC1091
    . "$ROOT/actual/.env"
    set +a
    export ACTUAL_DATA_DIR="$ROOT/actual/.actual-api-cache"
    mkdir -p "$ACTUAL_DATA_DIR"
    export NODE_EXTRA_CA_CERTS="$ROOT/actual/actual-data/localhost.crt"
    cd "$ROOT"
    node "$@"
  )
}

eigen_overboekingen() { FINOS_SCHRIJVEN=1 node_met_env actual/koppel_eigen_overboekingen.mjs; }

SLOT="$ROOT/_audit/.mac-sync.lock"
sync() {
  if ! mkdir "$SLOT" 2>/dev/null; then
    # Een slot ouder dan twee uur is van een afgebroken run.
    if [ -n "$(find "$SLOT" -maxdepth 0 -mmin +120 2>/dev/null)" ]; then rmdir "$SLOT"; mkdir "$SLOT"; else
      log "Er draait al een sync; overgeslagen"; return 0
    fi
  fi
  trap 'rmdir "$SLOT" 2>/dev/null' EXIT
  date -Iseconds >"$ROOT/_audit/laatste-syncpoging.txt"
  log "Sync gestart"
  cd "$ROOT"
  stap actual-start - start
  stap bank-sync - node_met_env actual/sync.mjs
  stap eigen-overboekingen - eigen_overboekingen
  stap spaarpotten - node_met_env actual/koppel_spaarpotten.mjs
  stap export - node_met_env actual/export.mjs
  stap paypal - node_met_env actual/paypal_abonnementen.mjs
  stap werkboek - "$PY" -X utf8 -m finos run
  stap backup - "$PY" tools/backup_maak.py
  stap retentie - "$PY" tools/backup_retentie.py --opruimen
  stap bronstatus altijd node_met_env actual/bronstatus.mjs
  stap web-controle altijd "$PY" tools/web_controle.py
  stap dagstaat altijd "$PY" tools/dagstaat.py
  stap overzicht-controle altijd "$PY" -X utf8 tools/overzicht_controle.py
  stap backup-extern altijd "$PY" tools/backup_extern.py
  stap vervalmeldingen altijd "$PY" tools/vervalmeldingen.py
  if [ "$KETEN_FOUT" = 0 ]; then
    date -Iseconds >"$ROOT/_audit/laatste-sync.txt"
    log "Sync geslaagd"
  else
    printf '%s | exitcode %s | %s\n' "$(date -Iseconds)" "$KETEN_FOUT" "${MISLUKT[*]}" >>"$ROOT/_audit/keten-fouten.log"
    log "Sync mislukt: ${MISLUKT[*]}"
  fi
  return "$KETEN_FOUT"
}

bewaak() {
  antwoordt https://localhost:5010/api/gezond && antwoordt https://localhost:5006/ && return 0
  log "App of Actual antwoordt niet; opnieuw starten"
  start
}

case "${1:-status}" in
  start) start ;;
  stop) docker_klaar && compose stop ;;
  status) status ;;
  bouw) bouw ;;
  sync) sync ;;
  bewaak) bewaak ;;
  bankkoppeling) shift; "$PY" -X utf8 "$ROOT/tools/bankkoppeling.py" "$@" ;;
  *) sed -n 2,12p "$0"; exit 2 ;;
esac
