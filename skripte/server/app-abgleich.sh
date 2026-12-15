#!/bin/bash
# ============================================================================
#  Hofer Tool intern ausliefern: Abgleich (läuft auf HOF-CHSO-LNX01)
# ----------------------------------------------------------------------------
#  Warum: Die App kommt sonst nur von GitHub Pages. Fällt das Internet aus,
#  laden die PCs im Haus sie nicht mehr (auch nicht mit Strg + F5), obwohl
#  die Datenbank im Haus läuft. Darum liefert LNX01 dieselbe Fassung selbst
#  aus: https://api.hofertool.ch:9443/ (Wunsch Patrick 15. Dezember 2026).
#
#  Was es tut (jede Minute über den systemd-Timer hofertool-app-abgleich):
#   1. Zertifikat: nimmt das gültige Zertifikat von api.hofertool.ch, das auf
#      diesem Server schon für Port 443 liegt (wird dort erneuert), und
#      kopiert es nach /opt/hofertool-app/zert, wenn es sich geändert hat.
#      Der bestehende Eingang auf 443 wird nie angefasst.
#   2. Fassung: fragt GitHub, ob der Zweig server-app (fertig gebaute
#      Live-Fassung, legt ausliefern.yml an) neu ist. Nur dann holt es ihn
#      und schaltet in einem Schritt um (zwei Ordner a/b, Verweis „aktuell“),
#      damit nie eine halbe Fassung ausgeliefert wird.
#  Ohne Internet bleibt einfach die letzte Fassung stehen.
#
#  Aufruf von Hand:  sudo /opt/hofertool-app/abgleich.sh          (Abgleich)
#                    sudo /opt/hofertool-app/abgleich.sh --zert   (nur Zertifikat neu suchen)
#  Protokoll:        /opt/hofertool-app/abgleich.log (nur Änderungen und Fehler)
# ============================================================================
set -u
D=/opt/hofertool-app
REPO=${HOFERTOOL_REPO:-https://github.com/HoferTool/hofertool.git}
NAME=api.hofertool.ch
BEHAELTER=hofertool-app
LOG=$D/abgleich.log
mkdir -p "$D/www" "$D/zert"
chmod 700 "$D/zert"

log() { echo "$(date '+%F %T') $*" >> "$LOG"; }

# Nie zwei Läufe gleichzeitig (der erste Download kann Minuten dauern)
exec 9>"$D/.sperre"
flock -n 9 || exit 0

# ---------------------------------------------------------------- Zertifikat
# Sucht auf dem Server ein gültiges Zertifikat für api.hofertool.ch (oder
# *.hofertool.ch) mit passendem Schlüssel daneben. Bevorzugt die Datei mit
# ganzer Kette und spätestem Ablauf. Ausgabe: "zertifikat|schlüssel".
zert_suchen() {
  local f k pub kp ende anzahl best="" bestende=0 bestanz=0
  while IFS= read -r f; do
    openssl x509 -in "$f" -noout -checkend 86400 >/dev/null 2>&1 || continue
    openssl x509 -in "$f" -noout -ext subjectAltName 2>/dev/null \
      | grep -qE "DNS:(api\.hofertool\.ch|\*\.hofertool\.ch)([, ]|$)" || continue
    pub=$(openssl x509 -in "$f" -noout -pubkey 2>/dev/null | sha256sum)
    for k in "$(dirname "$f")"/*; do
      [ -f "$k" ] && [ "$k" != "$f" ] || continue
      [ "$(stat -c %s "$k")" -lt 20000 ] || continue
      kp=$(openssl pkey -in "$k" -pubout 2>/dev/null | sha256sum)
      [ "$kp" = "$pub" ] || continue
      ende=$(date -d "$(openssl x509 -in "$f" -noout -enddate | cut -d= -f2)" +%s 2>/dev/null || echo 0)
      anzahl=$(grep -c "BEGIN CERTIFICATE" "$f")
      if [ "$ende" -gt "$bestende" ] || { [ "$ende" -eq "$bestende" ] && [ "$anzahl" -gt "$bestanz" ]; }; then
        best="$f|$k"; bestende=$ende; bestanz=$anzahl
      fi
      break
    done
  done < <(find /etc /opt /var/lib /root /srv /home /usr/local \
             \( -path /var/lib/docker/overlay2 -o -path /var/lib/containerd -o -path /opt/supabase/volumes/storage \
                -o -path /opt/supabase/volumes/db/data -o -path /opt/supabase-backups -o -path "$D" \
                -o -path /var/lib/docker/volumes/supabase_db-config \) -prune \
             -o -type f \( -name '*.pem' -o -name '*.crt' -o -name '*.cer' \) -size -64k -print 2>/dev/null)
  echo "$best"
}

zert_abgleichen() {
  local quelle zert schl erzwingen=${1:-}
  [ -f "$D/zert-quelle" ] && quelle=$(cat "$D/zert-quelle") || quelle=""
  zert=${quelle%%|*}; schl=${quelle##*|}
  # Neu suchen, wenn noch keine Quelle, Quelle weg oder bald abgelaufen
  # (höchstens einmal pro Stunde, die Suche läuft über die Platte)
  if [ -n "$erzwingen" ] || [ -z "$quelle" ] || [ ! -f "$zert" ] || [ ! -f "$schl" ] \
     || ! openssl x509 -in "$zert" -noout -checkend 864000 >/dev/null 2>&1; then
    if [ -n "$erzwingen" ] || [ ! -f "$D/.zert-gesucht" ] || [ -n "$(find "$D/.zert-gesucht" -mmin +60)" ]; then
      touch "$D/.zert-gesucht"
      quelle=$(zert_suchen)
      if [ -n "$quelle" ]; then echo "$quelle" > "$D/zert-quelle"; log "Zertifikat gefunden: $quelle"; fi
      zert=${quelle%%|*}; schl=${quelle##*|}
    fi
  fi
  [ -n "$quelle" ] && [ -f "$zert" ] && [ -f "$schl" ] || return 1
  if ! cmp -s "$zert" "$D/zert/fullchain.pem" || ! cmp -s "$schl" "$D/zert/privkey.pem"; then
    install -m 600 "$zert" "$D/zert/fullchain.pem.neu" && install -m 600 "$schl" "$D/zert/privkey.pem.neu" \
      && mv -f "$D/zert/fullchain.pem.neu" "$D/zert/fullchain.pem" && mv -f "$D/zert/privkey.pem.neu" "$D/zert/privkey.pem"
    log "Zertifikat übernommen (gültig bis $(openssl x509 -in "$D/zert/fullchain.pem" -noout -enddate | cut -d= -f2))"
    docker exec "$BEHAELTER" nginx -s reload >/dev/null 2>&1 || true
  fi
  return 0
}

if [ "${1:-}" = "--zert" ]; then
  zert_abgleichen erzwingen && { cat "$D/zert-quelle"; exit 0; }
  exit 2
fi
zert_abgleichen || true

# ------------------------------------------------------------------- Fassung
neu=$(timeout 30 git ls-remote "$REPO" refs/heads/server-app 2>/dev/null | cut -f1)
[ -n "$neu" ] || exit 0                      # kein Internet oder Zweig fehlt: alte Fassung bleibt
alt=$(cat "$D/stand" 2>/dev/null || true)
[ "$neu" = "$alt" ] && [ -e "$D/www/aktuell/index.html" ] && exit 0

if [ ! -d "$D/repo/.git" ]; then
  git init -q "$D/repo" && git -C "$D/repo" remote add origin "$REPO"
fi
if ! timeout 1200 git -C "$D/repo" fetch -q --depth 1 origin server-app 2>>"$LOG"; then
  log "Holen fehlgeschlagen, alte Fassung bleibt"; exit 1
fi
git -C "$D/repo" update-ref refs/heads/server-app FETCH_HEAD

aktiv=$(readlink "$D/www/aktuell" 2>/dev/null || true)
ziel=a; [ "$aktiv" = a ] && ziel=b
rm -rf "$D/www/$ziel"; mkdir -p "$D/www/$ziel"
if ! git -C "$D/repo" archive server-app | tar -x -C "$D/www/$ziel"; then
  log "Auspacken fehlgeschlagen, alte Fassung bleibt"; rm -rf "$D/www/$ziel"; exit 1
fi
if [ ! -s "$D/www/$ziel/index.html" ] || [ ! -s "$D/www/$ziel/sw.js" ]; then
  log "Fassung unvollständig (index.html/sw.js fehlt), alte Fassung bleibt"; rm -rf "$D/www/$ziel"; exit 1
fi
chmod -R a+rX "$D/www/$ziel"
# In einem Schritt umschalten (relativer Verweis, damit er im Behälter stimmt)
ln -sfn "$ziel" "$D/www/aktuell.neu" && mv -Tf "$D/www/aktuell.neu" "$D/www/aktuell"
echo "$neu" > "$D/stand"
log "Neue Fassung ${neu:0:7} ausgeliefert ($(git -C "$D/repo" log -1 --format=%s server-app))"

# Alte Stände im Zwischenlager wegräumen, damit die Platte nicht vollläuft
git -C "$D/repo" reflog expire --expire=now --all 2>/dev/null
git -C "$D/repo" gc -q --prune=now 2>/dev/null
# Protokoll kurz halten
if [ "$(wc -l < "$LOG")" -gt 3000 ]; then tail -n 1000 "$LOG" > "$LOG.neu" && mv -f "$LOG.neu" "$LOG"; fi
exit 0
