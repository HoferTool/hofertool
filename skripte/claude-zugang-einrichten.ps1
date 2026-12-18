# =================================================================
#  CLAUDE-ZUGANG EINRICHTEN (einmal, an einem PC in der Firma)
#
#  Wozu: Claude soll Daten, Einstellungen und Datenbank-Änderungen in
#  der Live-Datenbank selbst machen können (Wunsch Patrick, 6. Dezember
#  2026: "finde einen Weg, dass du es selber machen kannst").
#
#  Was es macht:
#   1. holt sql/claude-zugang.sql (Funktion claude_sql, Protokoll)
#   2. erzeugt einen neuen, zufälligen Schlüssel (nur auf diesem PC)
#   3. spielt das SQL und den Fingerabdruck des Schlüssels auf
#      HOF-CHSO-LNX01 ein (fragt das Passwort von hoferadmin);
#      ein früherer Claude-Schlüssel wird dabei gesperrt
#   4. legt den Schlüssel in die Zwischenablage; er kommt danach als
#      Netzwerk-Geheimnis in die Claude-Umgebung, nirgends sonst hin
#
#  Start (normale PowerShell):
#     irm https://raw.githubusercontent.com/HoferTool/hofertool/main/skripte/claude-zugang-einrichten.ps1 -OutFile $env:TEMP\cz.ps1; powershell -ExecutionPolicy Bypass -File $env:TEMP\cz.ps1
#  Nochmals ausführen ist gefahrlos (gibt einen neuen Schlüssel).
#
#  Für eine weitere Person (eigenes Claude-Konto, z. B. Suemi):
#     ... -File $env:TEMP\cz.ps1 -Fuer Suemi
#  Dann bekommt diese Person einen eigenen Schlüssel; Patricks Schlüssel
#  bleibt gültig, gesperrt wird nur ein früherer Schlüssel derselben
#  Person. Ohne -Fuer wird nur Patricks eigener Schlüssel ersetzt, die
#  Schlüssel anderer Personen bleiben (seit 18. Dezember 2026).
# =================================================================

param([string]$Fuer = "")

$ErrorActionPreference = "Stop"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$QUELLE = "https://raw.githubusercontent.com/HoferTool/hofertool/main/sql/claude-zugang.sql"
$SERVER = "hoferadmin@HOF-CHSO-LNX01"

function Gut([string]$t)  { Write-Host "   $t" -ForegroundColor Green }
function Warn([string]$t) { Write-Host "   $t" -ForegroundColor Yellow }
function Fertig([int]$c) { Write-Host ""; Read-Host "Enter drücken zum Schliessen" | Out-Null; exit $c }

Write-Host ""
Write-Host "Claude-Zugang zur Datenbank einrichten" -ForegroundColor Cyan
Write-Host ""

try {
  $sql = (Invoke-WebRequest -UseBasicParsing $QUELLE).Content
} catch {
  Warn "Konnte das SQL nicht holen: $($_.Exception.Message)"; Fertig 1
}

# 32 zufällige Bytes = 256 Bit, nicht zu erraten
$bytes = New-Object byte[] 32
[Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
$schluessel = "hc_" + ([Convert]::ToBase64String($bytes).TrimEnd("=").Replace("+", "-").Replace("/", "_"))
$sha = [Security.Cryptography.SHA256]::Create()
$hash = -join ($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($schluessel)) | ForEach-Object { $_.ToString("x2") })
$heute = Get-Date -Format "yyyy-MM-dd HH:mm"

# Je Person ein eigener Schlüssel: die Notiz beginnt mit "für Name: ".
# Nur Buchstaben im Namen, damit nichts ins SQL rutscht.
$Fuer = ($Fuer -replace '[^\p{L}]', '')
if ($Fuer) {
  $vorsatz = "für ${Fuer}: "
  $sperren = "update public.claude_zugang set aktiv = false where aktiv and notiz like 'für ${Fuer}:%'"
  Write-Host "Eigener Schlüssel für $Fuer (Patricks Schlüssel bleibt gültig)" -ForegroundColor Cyan
} else {
  $vorsatz = ""
  $sperren = "update public.claude_zugang set aktiv = false where aktiv and coalesce(notiz, '') not like 'für %'"
}

$sql += "`n-- Schlüssel (nur sein Fingerabdruck)`n"
$sql += "$sperren;`n"
$sql += "insert into public.claude_zugang (schluessel_hash, notiz) values ('$hash', '$vorsatz' || 'eingerichtet $heute auf $env:COMPUTERNAME');`n"
$sql += "select 'Schluessel' as punkt, case when exists (select 1 from public.claude_zugang where aktiv and schluessel_hash = '$hash') then 'ok' else 'FEHLT' end as ergebnis;`n"

# ohne BOM, sonst stolpert psql über das erste Zeichen
$datei = Join-Path $env:TEMP "claude-zugang.sql"
[IO.File]::WriteAllText($datei, $sql, (New-Object Text.UTF8Encoding $false))

Write-Host "Jetzt fragt der Server zweimal nach dem Passwort von hoferadmin" -ForegroundColor Cyan
Write-Host "(einmal zum Kopieren, einmal zum Einspielen, evtl. noch für sudo)."
Write-Host ""
scp $datei "${SERVER}:/tmp/claude-zugang.sql"
if ($LASTEXITCODE -ne 0) { Remove-Item $datei -Force; Warn "Kopieren auf den Server ging nicht."; Fertig 1 }
ssh -t $SERVER "sudo docker exec -i supabase-db psql -U postgres -d postgres -v ON_ERROR_STOP=1 < /tmp/claude-zugang.sql; e=`$?; rm -f /tmp/claude-zugang.sql; exit `$e"
$ok = ($LASTEXITCODE -eq 0)
Remove-Item $datei -Force
if (-not $ok) { Warn "Einspielen ging nicht (siehe oben). Nichts weiter tun, Claude Bescheid geben."; Fertig 1 }

Set-Clipboard -Value $schluessel
Write-Host ""
Gut "Fertig auf dem Server. Der Schlüssel ist jetzt in der Zwischenablage."
Write-Host ""
if ($Fuer) { Write-Host "Letzter Schritt (im Claude-Konto von $Fuer, im Browser):" -ForegroundColor Cyan } else { Write-Host "Letzter Schritt (im Browser auf diesem PC):" -ForegroundColor Cyan }
Write-Host "  1. https://claude.ai/code öffnen, unten bei der Umgebung 'Default' auf das Zahnrad / Bearbeiten"
Write-Host "  2. 'Network secrets' -> 'Add secret'"
Write-Host "  3. Host bzw. Allowed websites:  api.hofertool.ch"
Write-Host "  4. Header-Name:  X-Claude-Schluessel   (Prefix 'Bearer' leer machen)"
Write-Host "  5. Value / Token:  Strg + V   -> Add"
Write-Host ""
Write-Host "Falls die Zwischenablage leer ist, hier der Schlüssel (nicht weitergeben, nicht in den Chat):"
Write-Host "  $schluessel" -ForegroundColor Yellow
Fertig 0
