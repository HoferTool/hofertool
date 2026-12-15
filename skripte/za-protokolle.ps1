# =================================================================
#  LIEFERANTENPROTOKOLLE ZA EXTERN — Scans aus dem Ordner in die App
#
#  Läuft alle fünf Minuten in der Aufgabe "HoferTool" (hofertool.ps1),
#  ohne Knopf in der App. Wunsch Patrick 11. Dezember 2026: Protokolle
#  der Lieferanten (z. B. Schichtdicken), die auf Papier in die
#  Spedition kommen, werden dort zusammen mit dem Begleitblatt zum
#  ZA extern eingescannt und landen im Ordner
#  "Lieferantenprotokolle ZA Extern". Die App weist sie danach von
#  selbst der Bestellung ZA extern und dem FA zu (QR-Code bzw. Nummer
#  auf dem Begleitblatt, src/daten/zaProtokolle.js).
#
#  Dieses Programm lädt nur jede neue Datei (PDF, JPG, PNG, TIF) hoch
#  und trägt sie in za_protokolle ein. Eine Datei zählt als neu, wenn
#  Name, Grösse und Änderungszeit noch nicht in der App stehen; so lädt
#  auch ein zweiter Rechner mit demselben Ordner nichts doppelt.
#
#  DAS PROGRAMM LIEST NUR. Im Ordner wird nie etwas gelöscht,
#  verschoben, umbenannt oder geändert.
#
#  Der Ordner: -Ordner "P:\...", sonst "za_protokoll_ordner" in
#  abgleich-einstellungen.json, sonst der Ordner aus der App
#  (Einstellungen → Dokumente → Lieferantenprotokolle ZA extern),
#  sonst wird "Lieferantenprotokolle ZA Extern" auf P:, G: und
#  G:\Dokumente gesucht. Gibt es ihn auf diesem Rechner nicht, tut das
#  Programm still nichts.
#
#  Aufruf:
#     .\za-protokolle.ps1            normaler Durchlauf
#     .\za-protokolle.ps1 -Probe     zeigt nur, was es hochladen würde
#
#  Braucht daneben dokumente-teile.ps1 und abgleich-einstellungen.json.
# =================================================================

param([switch]$Probe, [string]$Ordner)

$ErrorActionPreference = "Stop"
$ordnerHier = Split-Path -Parent $MyInvocation.MyCommand.Path
$einstDatei = Join-Path $ordnerHier "abgleich-einstellungen.json"
$standDatei = Join-Path $ordnerHier "za-protokolle-stand.json"
$protDatei  = Join-Path $ordnerHier "za-protokolle.log"
$hoechstensJeLauf = 40
$ORDNERNAME = "Lieferantenprotokolle ZA Extern"

[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

function Schreibe([string]$text) {
  $zeile = (Get-Date -Format "yyyy-MM-dd HH:mm:ss") + "  " + $text
  if ($Probe) { Write-Host $zeile }
  try {
    Add-Content -Path $protDatei -Value $zeile -Encoding UTF8
    $alle = Get-Content -Path $protDatei -Encoding UTF8
    if ($alle.Count -gt 3000) { $alle | Select-Object -Last 2000 | Set-Content -Path $protDatei -Encoding UTF8 }
  } catch { }
}

if (-not (Test-Path $einstDatei)) { Schreibe "abgleich-einstellungen.json fehlt"; exit 1 }
$E = Get-Content -Raw -Path $einstDatei -Encoding UTF8 | ConvertFrom-Json
$U = ($E.supabase_url).TrimEnd("/")
$KEY = $E.anon_key

# kennungen: schon hochgeladen (auch von anderen Rechnern, aus der App gelernt)
$stand = @{ token = $null; ablauf = 0; auffrischen = $null; kennungen = @(); gemeldet = $null; meldung = $null; suche = $null; befund = $null }
if (Test-Path $standDatei) {
  try {
    $g = Get-Content -Raw -Path $standDatei -Encoding UTF8 | ConvertFrom-Json
    $stand.token = $g.token; $stand.ablauf = [double]$g.ablauf; $stand.auffrischen = $g.auffrischen
    $stand.gemeldet = $g.gemeldet; $stand.meldung = $g.meldung; $stand.suche = $g.suche; $stand.befund = $g.befund
    if ($g.kennungen) { $stand.kennungen = @($g.kennungen) }
  } catch { }
}
function StandSichern {
  $stand | ConvertTo-Json -Depth 4 | Set-Content -Path $standDatei -Encoding UTF8
}

. (Join-Path $ordnerHier "dokumente-teile.ps1")

function Kennung($d) {
  return ($d.Name + "|" + $d.Length + "|" + $d.LastWriteTimeUtc.ToString("yyyy-MM-ddTHH:mm:ss"))
}
# Kurzer, fester Name in der Ablage aus der Kennung (gleiche Datei = gleicher Pfad)
function AblageName([string]$kennung, [string]$endung) {
  $sha = [Security.Cryptography.SHA1]::Create()
  $h = ($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($kennung)) | ForEach-Object { $_.ToString("x2") }) -join ""
  return "gewatec-fa/zaprot-" + $h.Substring(0, 20) + $endung
}
function NochInArbeit($datei) {
  try { $s = [IO.File]::Open($datei.FullName, "Open", "Read", "None"); $s.Close(); return $false }
  catch { return $true }
}

function OrdnerFinden([string]$ausApp) {
  $kand = @()
  if ($Ordner) { $kand += $Ordner }
  if ($E.za_protokoll_ordner) { $kand += [string]$E.za_protokoll_ordner }
  if ($ausApp) { $kand += $ausApp }
  if (-not $kand.Count) {
    $kand += @("P:\$ORDNERNAME", "G:\$ORDNERNAME", "G:\Dokumente\$ORDNERNAME", "P:\Dokumente\$ORDNERNAME")
  }
  foreach ($k in $kand) {
    try { $p = PfadAufloesen $k; if ($p -and (Test-Path -LiteralPath $p)) { return $p } } catch { }
  }
  # 15.12.2026: Ordner nicht da. Oft stimmt nur die Schreibweise des letzten Ordners nicht
  # ("LieferantenprotokolleZA" statt "Lieferantenprotokolle ZA Extern"): im übergeordneten
  # Ordner einen Unterordner nehmen, der mit "Lieferantenprotokoll" beginnt (ohne Leerzeichen
  # verglichen). Nur lesen, es wird nichts angelegt.
  foreach ($k in $kand) {
    try {
      $p = PfadAufloesen $k
      if (-not $p) { continue }
      $oben = Split-Path -Parent $p.TrimEnd("\")
      if (-not $oben -or -not (Test-Path -LiteralPath $oben)) { continue }
      $ziel = ((Split-Path -Leaf $p.TrimEnd("\")) -replace '\s', '').ToLower()
      $treffer = @(Get-ChildItem -LiteralPath $oben -Directory -ErrorAction Stop | Where-Object {
        $n = ($_.Name -replace '\s', '').ToLower(); $n -eq $ziel -or $n.StartsWith("lieferantenprotokoll") })
      if ($treffer.Count -ge 1) { return $treffer[0].FullName }
    } catch { }
  }
  return $null
}

# Wo bricht der Pfad ab? -> "\\server\freigabe\a (da) | b fehlt, vorhanden: x, y, z"
# Nur Ordnernamen, damit man aus der Ferne sieht, wie der Ordner wirklich heisst.
function PfadPruefen([string]$roh) {
  try {
    $p = PfadAufloesen $roh
    if (-not $p) { return "" }
    $p = $p.TrimEnd("\")
    $teile = @($p -split '\\' | Where-Object { $_ -ne "" })
    $anfang = 0; $bis = ""
    if ($p.StartsWith("\\")) {
      if ($teile.Count -lt 2) { return "Pfad unvollständig" }
      $bis = "\\" + $teile[0] + "\" + $teile[1]; $anfang = 2
      if (-not (Test-Path -LiteralPath $bis)) { return ("Freigabe " + $bis + " nicht erreichbar (Konto " + $env:USERNAME + ")") }
    } else {
      $bis = $teile[0]; $anfang = 1
      if (-not (Test-Path -LiteralPath ($bis + "\"))) { return ("Laufwerk " + $bis + " fehlt") }
    }
    for ($i = $anfang; $i -lt $teile.Count; $i++) {
      $weiter = $bis + "\" + $teile[$i]
      if (-not (Test-Path -LiteralPath $weiter)) {
        $da = @(Get-ChildItem -LiteralPath $bis -Directory -ErrorAction SilentlyContinue | Select-Object -First 40 | ForEach-Object { $_.Name })
        return ($bis + " ist da, aber nicht """ + $teile[$i] + """. Vorhanden: " + ($da -join ", "))
      }
      $bis = $weiter
    }
    return ($bis + " ist da, aber nicht lesbar")
  } catch { return ("Prüfen ging nicht: " + $_.Exception.Message) }
}

function SucheMelden([string]$ausApp, [string]$fehler) {
  try {
    $pruefung = ""
    if ($Ordner) { $pruefung = PfadPruefen $Ordner }
    elseif ($E.za_protokoll_ordner) { $pruefung = PfadPruefen ([string]$E.za_protokoll_ordner) }
    elseif ($ausApp) { $pruefung = PfadPruefen $ausApp }
    # Sofort melden, wenn sich der Befund geändert hat (Pfad in der App neu gesetzt), sonst stündlich
    $alt = 1e9; try { if ($stand.suche) { $alt = ((Get-Date) - [datetime]$stand.suche).TotalMinutes } } catch { }
    if ($alt -lt 60 -and $stand.befund -eq ($ausApp + "|" + $pruefung)) { return }
    $konto = $env:USERNAME; try { $konto = [Security.Principal.WindowsIdentity]::GetCurrent().Name } catch { }
    Aendern "Post" "app_config?on_conflict=schluessel" @{ schluessel = ("za_protokoll_suche:" + $env:COMPUTERNAME);
      wert = (@{ zeit = (Get-Date).ToUniversalTime().ToString("o"); rechner = $env:COMPUTERNAME; konto = $konto; ausApp = $ausApp
        gefunden = $false; fehler = $fehler; pruefung = $pruefung } | ConvertTo-Json -Compress) } "resolution=merge-duplicates"
    $stand.suche = (Get-Date).ToString("o"); $stand.befund = ($ausApp + "|" + $pruefung); StandSichern
  } catch { }
}

$jetztIso = (Get-Date).ToUniversalTime().ToString("o")
$status = @{ immer = $true; zeit = $jetztIso; gesehen = $jetztIso; rechner = $env:COMPUTERNAME; ordner = $null;
             dateien = 0; neu = 0; fehler = $null }
try {
  Anmelden
  $ausApp = $null
  try { $k = @(Lesen "app_config?select=wert&schluessel=eq.za_protokoll_pfad"); if ($k.Count) { $ausApp = [string]$k[0].wert } } catch { }
  $pfad = OrdnerFinden $ausApp
  if (-not $pfad) {
    # Ordner auf diesem Rechner nicht da: nichts tun (die Aufgabe läuft auf jedem Rechner).
    # Höchstens stündlich je Rechner melden, was gesucht wurde, damit man aus der Ferne sieht,
    # warum nichts ankommt (12.12.2026: kein Stand nach dem Einrichten)
    if ($Probe) { Write-Host "Ordner nicht gefunden." }
    else { SucheMelden $ausApp $null }
    exit 0
  }
  $status.ordner = $pfad

  # Was schon in der App ist (einmal je Durchlauf, die Tabelle ist klein)
  $bekannt = New-Object 'System.Collections.Generic.HashSet[string]'
  foreach ($r in @(Lesen "za_protokolle?select=kennung&limit=50000")) { [void]$bekannt.Add([string]$r.kennung) }

  $dateien = @(Get-ChildItem -LiteralPath $pfad -File -ErrorAction Stop |
    Where-Object { $_.Extension -match '^\.(pdf|jpe?g|png|tiff?)$' } | Sort-Object LastWriteTime)
  $status.dateien = $dateien.Count
  foreach ($d in $dateien) {
    if ($status.neu -ge $hoechstensJeLauf) { break }
    $kennung = Kennung $d
    if ($bekannt.Contains($kennung)) { continue }
    # Der Scanner schreibt die Datei vielleicht gerade noch: beim nächsten Mal
    if (((Get-Date) - $d.LastWriteTime).TotalSeconds -lt 60 -or (NochInArbeit $d)) { continue }
    $endung = $d.Extension.ToLower()
    if ($Probe) { Write-Host ("Würde hochladen: " + $d.Name); $status.neu++; continue }
    $art = switch -regex ($endung) { '\.pdf' { "application/pdf" } 'jpe?g' { "image/jpeg" } '\.png' { "image/png" } default { "image/tiff" } }
    $ablage = AblageName $kennung $endung
    $kopie = $null
    try {
      $kopie = LesendKopieren $d
      Anmelden
      $h = Kopf; $h["x-upsert"] = "true"
      Invoke-RestMethod -Method Post -Uri "$U/storage/v1/object/zeichnungen/$ablage" -Headers $h -ContentType $art -InFile $kopie.FullName -TimeoutSec 300 | Out-Null
      # ignore-duplicates: hat ein anderer Rechner dieselbe Datei eben eingetragen, bleibt seine Zeile
      Aendern "Post" "za_protokolle?on_conflict=kennung" @{ kennung = $kennung; name = $d.Name; pfad = $ablage; zustand = "neu"
        url = "$U/storage/v1/object/public/zeichnungen/$ablage"; erstellt_von = "Spedition (Scan)" } "resolution=ignore-duplicates,return=minimal"
      [void]$bekannt.Add($kennung)
      $status.neu++
    } catch {
      $status.fehler = $d.Name + ": " + $_.Exception.Message
      Schreibe ("Nicht hochgeladen " + $d.Name + ": " + $_.Exception.Message + $(if ($_.ErrorDetails -and $_.ErrorDetails.Message) { " " + $_.ErrorDetails.Message } else { "" }))
    } finally {
      if ($kopie) { Remove-Item -LiteralPath $kopie.DirectoryName -Recurse -Force -ErrorAction SilentlyContinue }
    }
  }
  if ($status.neu -gt 0) { Schreibe ("Lieferantenprotokolle: " + $status.neu + " hochgeladen aus " + $pfad) }
} catch {
  $status.fehler = $_.Exception.Message
  Schreibe ("Fehler: " + $_.Exception.Message)
  if (-not $status.ordner -and -not $Probe) { SucheMelden $null $status.fehler }
}

# Stand für Einstellungen → Dokumente, sparsam: bei Neuem, Fehler oder Änderung, sonst höchstens halbstündlich
if ($status.neu -gt 0) { $status.zuletzt = @{ zeit = $jetztIso; anzahl = $status.neu } }
elseif ($stand.meldung) { try { $l = $stand.meldung | ConvertFrom-Json; if ($l.zuletzt) { $status.zuletzt = $l.zuletzt } } catch { } }
if (-not $Probe -and $status.ordner) {
  $kurz = ($status.ordner + "|" + $status.dateien + "|" + $status.fehler)
  $alt = 1e9; try { if ($stand.gemeldet) { $alt = ((Get-Date) - [datetime]$stand.gemeldet.zeit).TotalMinutes } } catch { }
  if ($status.neu -gt 0 -or -not $stand.gemeldet -or $stand.gemeldet.kurz -ne $kurz -or $alt -ge 30) {
    try {
      Aendern "Post" "app_config?on_conflict=schluessel" @{ schluessel = "za_protokoll_status";
        wert = ($status | ConvertTo-Json -Compress -Depth 3) } "resolution=merge-duplicates"
      $stand.gemeldet = @{ zeit = (Get-Date).ToString("o"); kurz = $kurz }
      $stand.meldung = ($status | ConvertTo-Json -Compress -Depth 3)
    } catch { Schreibe ("Stand nicht gemeldet: " + $_.Exception.Message) }
  }
  StandSichern
} elseif ($Probe) {
  Write-Host ("Probelauf: " + $status.dateien + " Dateien im Ordner, " + $status.neu + " neu, nichts hochgeladen.")
}
exit 0
