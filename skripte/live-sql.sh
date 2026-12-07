#!/usr/bin/env bash
# =================================================================
#  SQL AUF DER LIVE-DATENBANK (für Claude in der Cloud-Sitzung)
#
#  Ruft public.claude_sql auf api.hofertool.ch auf. Den Schlüssel
#  (Kopf X-Claude-Schluessel) fügt das Netz der Claude-Umgebung selbst
#  an; er steht nirgends in Dateien. Ohne ihn: "kein Zugang".
#
#  Aufruf:  bash skripte/live-sql.sh "select wert from app_config where schluessel = 'qs_visum'"
#           bash skripte/live-sql.sh -f sql/datei.sql
#  Abfragen geben {"zeilen":[...]}, alles andere {"betroffen":n}.
#  Grenze: ein Aufruf darf höchstens rund 3 Sekunden laufen (anon).
# =================================================================
set -euo pipefail
U="https://api.hofertool.ch"
KEY="sb_publishable_tgAGlp5VcFbqcLqUVjVZga_k0TwzsYy"   # öffentlich, steht auch in der App
if [ "${1:-}" = "-f" ]; then BEFEHL="$(cat "$2")"; else BEFEHL="${1:?SQL fehlt}"; fi
# Über die Standardeingabe, damit auch grosse Befehle (z. B. Videos als base64) gehen.
printf '%s' "$BEFEHL" | python3 -c 'import json,sys; print(json.dumps({"befehl": sys.stdin.read()}))' |
  curl -sS --max-time 60 -X POST "$U/rest/v1/rpc/claude_sql" \
    -H "apikey: $KEY" -H "Content-Type: application/json" --data-binary @-
echo
