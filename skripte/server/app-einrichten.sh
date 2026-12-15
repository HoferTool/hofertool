#!/bin/bash
# ============================================================================
#  Hofer Tool intern ausliefern: Einrichtung auf HOF-CHSO-LNX01 (einmalig)
# ----------------------------------------------------------------------------
#  Danach laden die PCs im Haus die App von https://api.hofertool.ch:9443/
#  direkt vom eigenen Server, auch ohne Internet. GitHub Pages bleibt wie es
#  ist (iPads, Handys, Zurbrügg).
#
#  Aufruf (Patrick, PowerShell auf seinem PC, fragt das Passwort von hoferadmin):
#   ssh -t hoferadmin@HOF-CHSO-LNX01 "curl -fsSL https://raw.githubusercontent.com/HoferTool/hofertool/main/skripte/server/app-einrichten.sh -o /tmp/app-einrichten.sh && sudo bash /tmp/app-einrichten.sh"
#
#  Was es macht (mehrfach ausführbar, ändert nichts an Supabase, Cloudflare
#  oder dem bestehenden Eingang auf Port 443):
#   1. legt /opt/hofertool-app an und holt app-abgleich.sh
#   2. sucht das Zertifikat von api.hofertool.ch auf diesem Server
#   3. holt die aktuelle App (beim ersten Mal rund 150 MB)
#   4. startet einen kleinen eigenen Webserver (Docker-Behälter
#      hofertool-app, nginx) auf Port 9443
#   5. richtet den Timer ein, der jede Minute nach einer neuen Fassung schaut
#   6. prüft am Schluss, ob die Seite mit gültigem Zertifikat antwortet
#  Rückbau:  docker rm -f hofertool-app; systemctl disable --now hofertool-app-abgleich.timer
# ============================================================================
set -u
D=/opt/hofertool-app
PORT=9443
NAME=api.hofertool.ch
BEHAELTER=hofertool-app
ROH=${HOFERTOOL_ROH:-https://raw.githubusercontent.com/HoferTool/hofertool/main/skripte/server}

gut()    { echo -e "\e[32m  ok\e[0m  $*"; }
fehler() { echo -e "\e[31m  FEHLER\e[0m  $*"; }
schritt(){ echo; echo -e "\e[1m== $*\e[0m"; }

[ "$(id -u)" = 0 ] || { fehler "bitte mit sudo starten"; exit 1; }

schritt "1/6 Voraussetzungen"
for p in docker git openssl curl flock tar; do
  command -v $p >/dev/null || { fehler "$p fehlt"; exit 1; }
done
gut "docker, git, openssl, curl vorhanden"
mkdir -p "$D"
curl -fsSL "$ROH/app-abgleich.sh" -o "$D/abgleich.sh.neu" && bash -n "$D/abgleich.sh.neu" \
  && mv -f "$D/abgleich.sh.neu" "$D/abgleich.sh" && chmod 755 "$D/abgleich.sh" \
  || { fehler "app-abgleich.sh liess sich nicht von GitHub holen"; exit 1; }
gut "$D/abgleich.sh"
if command -v ss >/dev/null && ss -ltnH "sport = :$PORT" | grep -q . && ! docker ps --format '{{.Names}}' | grep -qx "$BEHAELTER"; then
  fehler "Port $PORT ist schon belegt:"; ss -ltnp "sport = :$PORT"; exit 1
fi
gut "Port $PORT frei"
echo "  Zur Info, wer heute Port 443 bedient (wird nicht verändert):"
ss -ltnpH "sport = :443" 2>/dev/null | sed 's/^/     /'

schritt "2/6 Zertifikat für $NAME suchen"
if quelle=$("$D/abgleich.sh" --zert); then
  gut "gefunden: ${quelle%%|*}"
  gut "gültig bis $(openssl x509 -in "$D/zert/fullchain.pem" -noout -enddate | cut -d= -f2)"
else
  fehler "Kein gültiges Zertifikat für $NAME mit Schlüssel auf diesem Server gefunden."
  echo "  Bitte diese Ausgabe als Bildschirmfoto an Claude schicken. Es wurde nichts gestartet."
  echo "  --- Hinweise ---"
  ss -ltnpH "sport = :443"
  docker ps --format '{{.Names}}  {{.Image}}  {{.Ports}}' | grep -E "443|caddy|nginx|traefik|kong" || true
  exit 2
fi

schritt "3/6 App holen (beim ersten Mal ein paar Minuten)"
"$D/abgleich.sh"
if [ -s "$D/www/aktuell/index.html" ]; then gut "Fassung $(cut -c1-7 "$D/stand") liegt in $D/www/aktuell"
else fehler "App liess sich nicht holen, siehe $D/abgleich.log"; tail -5 "$D/abgleich.log"; exit 1; fi

schritt "4/6 Webserver auf Port $PORT"
cat > "$D/nginx.conf" <<'NGINX'
# Hofer Tool intern (von app-einrichten.sh geschrieben). Verhält sich wie
# GitHub Pages: Seite und Helfer immer frisch, Programmdateien lange.
server {
    listen 443 ssl;
    http2 on;
    server_name _;
    ssl_certificate     /zert/fullchain.pem;
    ssl_certificate_key /zert/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    # Wer aus Versehen http:// tippt, landet auf https://
    error_page 497 =301 https://$host:9443$request_uri;

    root /srv/aktuell;
    index index.html;
    charset utf-8;
    client_max_body_size 1m;
    server_tokens off;

    gzip on;
    gzip_types text/css application/javascript text/javascript application/json image/svg+xml application/manifest+json text/plain application/wasm;

    location ~* \.webmanifest$ { types { } default_type application/manifest+json; add_header Cache-Control "no-cache" always; }
    location ~* \.mjs$         { types { } default_type text/javascript; add_header Cache-Control "public, max-age=600" always; }
    location ~* \.wasm$        { types { } default_type application/wasm; add_header Cache-Control "public, max-age=600" always; }
    # Seite, Service Worker, Listen: immer beim Server nachfragen
    location ~* (\.html|\.json|/sw\.js|/)$ { add_header Cache-Control "no-cache" always; try_files $uri $uri/ =404; }
    # Gebaute Programmdateien haben den Inhalt im Namen
    location /assets/ { add_header Cache-Control "public, max-age=31536000, immutable" always; }
    location / { add_header Cache-Control "public, max-age=600" always; try_files $uri $uri/ =404; }
}
NGINX
# Docker Hub begrenzt Abrufe; sonst derselbe Stand über den Google-Spiegel
BILD=nginx:1.27-alpine
docker pull -q "$BILD" >/dev/null 2>&1 || { BILD=mirror.gcr.io/library/nginx:1.27-alpine; docker pull -q "$BILD" >/dev/null; } \
  || { fehler "nginx-Bild liess sich nicht laden (Internet?)"; exit 1; }
docker rm -f "$BEHAELTER" >/dev/null 2>&1 || true
docker run -d --name "$BEHAELTER" --restart unless-stopped \
  -p "$PORT:443" \
  -v "$D/www:/srv:ro" -v "$D/zert:/zert:ro" -v "$D/nginx.conf:/etc/nginx/conf.d/default.conf:ro" \
  --memory 256m --log-opt max-size=5m --log-opt max-file=2 \
  "$BILD" >/dev/null || { fehler "Webserver liess sich nicht starten"; exit 1; }
sleep 2
if docker exec "$BEHAELTER" nginx -t >/dev/null 2>&1; then gut "Behälter $BEHAELTER läuft"
else fehler "nginx meldet einen Fehler:"; docker logs --tail 20 "$BEHAELTER"; exit 1; fi
if command -v ufw >/dev/null && ufw status 2>/dev/null | grep -q "Status: active"; then
  ufw allow $PORT/tcp >/dev/null && gut "Firewall (ufw): Port $PORT offen"
fi

schritt "5/6 Jede Minute nach neuer Fassung schauen"
cat > /etc/systemd/system/hofertool-app-abgleich.service <<UNIT
[Unit]
Description=Hofer Tool: neue App-Fassung von GitHub holen
After=network-online.target docker.service
[Service]
Type=oneshot
ExecStart=$D/abgleich.sh
Nice=10
IOSchedulingClass=idle
UNIT
cat > /etc/systemd/system/hofertool-app-abgleich.timer <<UNIT
[Unit]
Description=Hofer Tool: jede Minute nach neuer App-Fassung schauen
[Timer]
OnBootSec=1min
OnUnitActiveSec=1min
AccuracySec=10s
[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
systemctl enable --now hofertool-app-abgleich.timer >/dev/null 2>&1 && gut "Timer hofertool-app-abgleich aktiv" \
  || fehler "Timer liess sich nicht einschalten"

schritt "6/6 Probe"
code=$(curl -sS --noproxy '*' --max-time 10 --resolve "$NAME:$PORT:127.0.0.1" -o /dev/null -w '%{http_code}' "https://$NAME:$PORT/" 2>&1)
sw=$(curl -sS --noproxy '*' --max-time 10 --resolve "$NAME:$PORT:127.0.0.1" -o /dev/null -w '%{http_code}' "https://$NAME:$PORT/sw.js" 2>&1)
if [ "$code" = 200 ] && [ "$sw" = 200 ]; then
  gut "https://$NAME:$PORT/ antwortet mit gültigem Zertifikat"
  echo
  echo -e "\e[32mFERTIG.\e[0m Interne PCs öffnen: https://$NAME:$PORT/"
else
  fehler "Probe: Seite $code, sw.js $sw"
  docker logs --tail 20 "$BEHAELTER"
  exit 1
fi
