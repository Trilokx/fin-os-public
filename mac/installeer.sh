#!/usr/bin/env bash
# Set up Fin OS on the macOS host: Python environment, Node dependencies and launchd tasks.
#
#   mac/installeer.sh             alles klaarzetten; de taken worden NIET geactiveerd
#   mac/installeer.sh --activeer  de taken activeren: starten bij aanmelden, bewaking elke
#                                 5 minuten en de sync om 07:00, 12:00, 17:00 en 22:00
#   mac/installeer.sh --stop      de taken weer uitzetten
#
# Activeer op één machine tegelijk: twee systemen die tegelijk met de bank
# synchroniseren, raken uit elkaar.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
AGENTS="$HOME/Library/LaunchAgents"
LABELS=(nl.finos.start nl.finos.bewaak nl.finos.sync)

plist() {
  local label="$1" commando="$2" extra="$3"
  cat <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$label</string>
  <key>ProgramArguments</key>
  <array><string>/bin/bash</string><string>$ROOT/mac/finos.sh</string><string>$commando</string></array>
  <key>StandardOutPath</key><string>$ROOT/_audit/launchd-$commando.log</string>
  <key>StandardErrorPath</key><string>$ROOT/_audit/launchd-$commando.log</string>
$extra
</dict>
</plist>
EOF
}

case "${1:-}" in
  --stop)
    for l in "${LABELS[@]}"; do launchctl bootout "gui/$(id -u)/$l" 2>/dev/null || true; done
    echo "Taken uitgezet."
    exit 0
    ;;
esac

chmod +x "$ROOT/mac/finos.sh"
mkdir -p "$ROOT/_audit" "$HOME/.finos"
chmod 700 "$HOME/.finos"

# Python: het werkboek en de controles.
if [ ! -x "$ROOT/.venv/bin/python" ]; then python3 -m venv "$ROOT/.venv"; fi
"$ROOT/.venv/bin/pip" install -q --upgrade pip
"$ROOT/.venv/bin/pip" install -q -e "$ROOT"

# Node: de scripts die met Actual praten (sync, koppelen, export).
(cd "$ROOT/actual" && npm ci --no-audit --no-fund --silent)

mkdir -p "$AGENTS"
plist nl.finos.start start "  <key>RunAtLoad</key><true/>" >"$AGENTS/nl.finos.start.plist"
plist nl.finos.bewaak bewaak "  <key>StartInterval</key><integer>300</integer>" >"$AGENTS/nl.finos.bewaak.plist"
TIJDEN=""
for uur in 7 12 17 22; do
  TIJDEN+="    <dict><key>Hour</key><integer>$uur</integer><key>Minute</key><integer>0</integer></dict>
"
done
plist nl.finos.sync sync "  <key>StartCalendarInterval</key>
  <array>
$TIJDEN  </array>" >"$AGENTS/nl.finos.sync.plist"
for l in "${LABELS[@]}"; do plutil -lint "$AGENTS/$l.plist" >/dev/null; done
echo "Klaargezet. Taken staan in $AGENTS (nog niet actief)."

if [ "${1:-}" = "--activeer" ]; then
  for l in "${LABELS[@]}"; do
    launchctl bootout "gui/$(id -u)/$l" 2>/dev/null || true
    launchctl bootstrap "gui/$(id -u)" "$AGENTS/$l.plist"
  done
  echo "Taken actief: start bij aanmelden, bewaking elke 5 minuten, sync om 07:00, 12:00, 17:00 en 22:00."
fi
