# =================================================================
#  GEWATEC-ABGLEICH EINRICHTEN (nur auf Patricks PC)
#
#  Legt C:\Hofer\Gewatec an, holt gewatec-takt.ps1 und unsichtbar.vbs,
#  fragt nach dem Dienstkonto und legt die Aufgabe "Hofer Gewatec" an
#  (alle 15 Minuten unsichtbar, solange das Konto angemeldet ist).
#  Bewusst NICHT die ganze Aufgabe "HoferTool" (einrichten.ps1): die
#  würde sonst auf einem zweiten Rechner WBGs, Zeichnungen usw. abgleichen.
#  Wunsch Patrick 29. November 2026 (Abgleich bis zum Echtstart).
#
#  Start (normale PowerShell):
#     irm https://raw.githubusercontent.com/HoferTool/hofertool/main/skripte/gewatec-einrichten.ps1 -OutFile $env:TEMP\ge.ps1; powershell -ExecutionPolicy Bypass -File $env:TEMP\ge.ps1
#  Nochmals ausführen ist gefahrlos.
# =================================================================

$ErrorActionPreference = "Stop"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$QUELLE = "https://raw.githubusercontent.com/HoferTool/hofertool/main/skripte"
# Adresse und öffentlicher Schlüssel der App (nicht geheim, stehen auch in der Website)
$U   = "https://api.hofertool.ch"
$KEY = "sb_publishable_tgAGlp5VcFbqcLqUVjVZga_k0TwzsYy"
$Ziel = "C:\Hofer\Gewatec"

function Gut([string]$t)  { Write-Host "   $t" -ForegroundColor Green }
function Warn([string]$t) { Write-Host "   $t" -ForegroundColor Yellow }
function Fertig([int]$c) { Write-Host ""; Read-Host "Enter drücken zum Schliessen" | Out-Null; exit $c }

New-Item -ItemType Directory -Force -Path $Ziel | Out-Null
foreach ($n in @("gewatec-takt.ps1", "unsichtbar.vbs")) {
  try {
    Invoke-WebRequest -UseBasicParsing -Uri ("$QUELLE/" + $n + "?t=" + (Get-Random)) -OutFile (Join-Path $Ziel $n)
    Gut "$n geholt"
  } catch { Warn "$n liess sich nicht holen: $($_.Exception.Message)"; Fertig 1 }
}

# Dienstkonto: aus einer früheren Einrichtung übernehmen, sonst fragen
$datei = Join-Path $Ziel "abgleich-einstellungen.json"
$mail = "abgleich@hoferco.ch"; $pw = ""
foreach ($d in @($datei, "C:\Hofer\Abgleich\abgleich-einstellungen.json")) {
  if (Test-Path $d) {
    try { $A = Get-Content -Raw -Path $d -Encoding UTF8 | ConvertFrom-Json
      if ($A.email -and $A.passwort -and ([string]$A.passwort -notmatch "HIER")) { $mail = [string]$A.email; $pw = [string]$A.passwort; break } } catch { }
  }
}
$a = Read-Host "E-Mail des Dienstkontos [Enter = $mail]"; if ($a.Trim()) { $mail = $a.Trim() }
$gut = $false
for ($v = 1; $v -le 3; $v++) {
  if (-not $pw -or $v -gt 1) {
    $sec = Read-Host "Passwort des Dienstkontos (wird nicht angezeigt)" -AsSecureString
    $pw = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec))
  }
  if (-not $pw) { break }
  try {
    $r = Invoke-RestMethod -Method Post -Uri "$U/auth/v1/token?grant_type=password" -Headers @{ apikey = $KEY } `
      -ContentType "application/json; charset=utf-8" -TimeoutSec 30 `
      -Body ([Text.Encoding]::UTF8.GetBytes((@{ email = $mail; password = $pw } | ConvertTo-Json -Compress)))
    if ($r.access_token) { $gut = $true; break }
  } catch { }
  Warn "Anmeldung klappt nicht (E-Mail oder Passwort falsch)."
}
if (-not $gut) { Warn "Ohne Dienstkonto geht es nicht. Nichts eingerichtet."; Fertig 1 }
$text = [ordered]@{ supabase_url = $U; anon_key = $KEY; email = $mail; passwort = $pw } | ConvertTo-Json
[IO.File]::WriteAllText($datei, $text, (New-Object Text.UTF8Encoding($true)))
Gut "Dienstkonto gespeichert (Datei enthält das Passwort, niemandem schicken)"

# Aufgabe: alle 15 Minuten unsichtbar, unter dem angemeldeten Konto
# (nur so sieht sie die Gewatec-Verbindung dieses Kontos)
$wer = [Security.Principal.WindowsIdentity]::GetCurrent().Name
try {
  $aktion = New-ScheduledTaskAction -Execute "wscript.exe" -WorkingDirectory $Ziel `
    -Argument ('//B //Nologo "' + (Join-Path $Ziel "unsichtbar.vbs") + '" gewatec-takt.ps1')
  $ausl = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(15) `
    -RepetitionInterval (New-TimeSpan -Minutes 15) -RepetitionDuration (New-TimeSpan -Days 3650)
  $einst = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 40)
  $prin = New-ScheduledTaskPrincipal -UserId $wer -LogonType Interactive
  Register-ScheduledTask -TaskName "Hofer Gewatec" -Action $aktion -Trigger $ausl -Settings $einst -Principal $prin -Force `
    -Description "Alle 15 Minuten: Gewatec und WinKalk nur lesen und Änderungen ins HOFER-ERP übernehmen (bis zum Echtstart)." | Out-Null
  Gut "Aufgabe 'Hofer Gewatec': alle 15 Minuten, solange $wer angemeldet ist"
} catch { Warn "Aufgabe liess sich nicht anlegen: $($_.Exception.Message)"; Fertig 1 }

Write-Host ""
Write-Host "Erster Abgleich läuft jetzt (dauert ein paar Minuten) ..." -ForegroundColor Cyan
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $Ziel "gewatec-takt.ps1") -Jetzt
if ($LASTEXITCODE -eq 0) { Gut "Fertig. Ab jetzt alle 15 Minuten von selbst." } else { Warn "Der erste Lauf hatte einen Fehler, siehe oben. Bitte Foto an Claude." }
Fertig 0
