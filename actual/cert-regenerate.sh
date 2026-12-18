#!/usr/bin/env bash
# Genereert het lokale TLS-certificaat opnieuw met alle nodige namen.
#
# Waarom: het oude certificaat dekte alleen 'localhost' en 127.0.0.1. Andere
# containers bereiken de proxy op 'finos-actual-proxy', en dan faalt de
# hostnaamcontrole. In plaats van TLS-verificatie uit te zetten
# (NODE_TLS_REJECT_UNAUTHORIZED=0) zetten we de namen in het certificaat.
#
# Het blijft een zelfondertekend certificaat voor lokaal gebruik.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DATA="$ROOT/actual/actual-data"
CRT="$DATA/localhost.crt"
KEY="$DATA/localhost.key"
CONF="$(mktemp)"

STAMP="$(date +%Y%m%d%H%M%S)"
[ -f "$CRT" ] && cp "$CRT" "$CRT.bak-$STAMP"
[ -f "$KEY" ] && cp "$KEY" "$KEY.bak-$STAMP"

cat > "$CONF" <<'EOF'
[req]
distinguished_name = dn
x509_extensions = ext
prompt = no
[dn]
CN = localhost
[ext]
basicConstraints = CA:TRUE
keyUsage = digitalSignature, keyEncipherment, keyCertSign
extendedKeyUsage = serverAuth
subjectAltName = @alt
[alt]
DNS.1 = localhost
IP.1 = 127.0.0.1
DNS.2 = finos-actual-proxy
DNS.3 = finos-actual-server
DNS.4 = actual_server
DNS.5 = host.docker.internal
EOF

openssl req -x509 -nodes -newkey rsa:2048 -days 3650 \
  -keyout "$KEY" -out "$CRT" -config "$CONF" >/dev/null 2>&1

rm -f "$CONF"
chmod 600 "$KEY"

echo "nieuw certificaat:"
openssl x509 -in "$CRT" -noout -subject -ext subjectAltName
