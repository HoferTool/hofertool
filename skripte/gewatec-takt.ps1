# =================================================================
#  GEWATEC-ABGLEICH IM TAKT
#
#  Holt alle 15 Minuten aus dem Gewatec (ODBC "PPS") und WinKalk
#  (ODBC "Kalkulation") nur lesend, was das HOFER-ERP braucht, schickt
#  es an den Server (gewatec_hochladen) und startet dort den Abgleich
#  (gewatec_abgleich, sql/gewatec-abgleich.sql). Wunsch Patrick
#  29. November 2026: "automatisiert ... bis wir dann echtstart haben",
#  "echtzeit, sobald sich in gewatec etwas ändert".
#
#  Hochgeladen wird eine Ansicht nur, wenn sie sich seit dem letzten Mal
#  geändert hat (Prüfsumme). Ohne Änderung läuft kein Abgleich, ausser
#  alle 6 Stunden einmal zur Sicherheit.
#
#  Die Gewatec-Verbindungen gibt es nur in 32 Bit: das Programm startet
#  sich darum für das Lesen selbst in der 32-Bit-PowerShell, je Verbindung
#  in einem eigenen Fenster (beide zusammen stürzten am 29.11. ab).
#
#  DAS PROGRAMM LIEST IM GEWATEC NUR. Alles läuft in einer Transaktion,
#  die am Schluss immer zurückgenommen wird.
#
#  Aufruf:
#     .\gewatec-takt.ps1            normaler Durchlauf (von hofertool.ps1)
#     .\gewatec-takt.ps1 -Jetzt     sofort, ohne auf die 15 Minuten zu warten;
#                                  schaltet den Takt auf diesem Rechner ein
#     .\gewatec-takt.ps1 -Aus       schaltet ihn auf diesem Rechner wieder aus
#  Braucht daneben abgleich-einstellungen.json (Dienstkonto).
#  Eingerichtet wird es mit gewatec-einrichten.ps1 (eigene Aufgabe
#  "Hofer Gewatec" in C:\Hofer\Gewatec). hofertool.ps1 ruft das Programm
#  zudem auf jedem Rechner auf; es läuft aber nur
#  dort, wo es einmal mit -Jetzt eingeschaltet wurde (Datei gewatec-takt.ein),
#  damit nicht mehrere Rechner gleichzeitig hochladen.
# =================================================================

param([switch]$Jetzt, [switch]$Aus, [string]$Teil = "", [string]$Ziel = "")

$ErrorActionPreference = "Stop"
$ordnerHier = Split-Path -Parent $MyInvocation.MyCommand.Path
$einstDatei = Join-Path $ordnerHier "abgleich-einstellungen.json"
$standDatei = Join-Path $ordnerHier "gewatec-takt-stand.json"
$protDatei  = Join-Path $ordnerHier "gewatec-takt.log"
$einDatei   = Join-Path $ordnerHier "gewatec-takt.ein"
$TAKT_MIN = 15
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

function Schreibe([string]$text) {
  $zeile = (Get-Date -Format "yyyy-MM-dd HH:mm:ss") + "  " + $(if ($Teil) { "[$Teil] " } else { "" }) + $text
  Write-Host $zeile
  try {
    Add-Content -Path $protDatei -Value $zeile -Encoding UTF8
    $alle = Get-Content -Path $protDatei -Encoding UTF8
    if ($alle.Count -gt 3000) { $alle | Select-Object -Last 2000 | Set-Content -Path $protDatei -Encoding UTF8 }
  } catch { }
}

# ---------- Lesen (läuft in der 32-Bit-PowerShell, schreibt die Zeilen als JSON-Dateien) ----------
$kultur = [System.Globalization.CultureInfo]::InvariantCulture
function Wert($rd, $i) {
  if ($rd.IsDBNull($i)) { return "" }
  $w = $rd.GetValue($i)
  if ($w -is [datetime]) { return $w.ToString("yyyy-MM-dd HH:mm:ss") }
  if ($w -is [byte[]]) { return "" }
  if ($w -is [bool]) { if ($w) { return "1" } else { return "0" } }
  if ($w -is [System.IFormattable]) { return $w.ToString($null, $kultur) }
  return [string]$w
}
# $wo schränkt schon im Gewatec ein (schneller); klappt das nicht, wird alles gelesen
# und unten in PowerShell ausgewählt (die Filter dort gelten immer)
function Holen($verb, $tr, [string]$name, [string]$wo = "") {
  $bef = $verb.CreateCommand(); $bef.Transaction = $tr; $bef.CommandTimeout = 600
  $rd = $null
  if ($wo) {
    try { $bef.CommandText = 'SELECT * FROM "DBA"."' + $name + '" WHERE ' + $wo; $rd = $bef.ExecuteReader() }
    catch { Schreibe ("$name ohne Einschränkung gelesen: " + $_.Exception.Message); $rd = $null }
  }
  if (-not $rd) { $bef.CommandText = 'SELECT * FROM "DBA"."' + $name + '"'; $rd = $bef.ExecuteReader() }
  $namen = 0..($rd.FieldCount - 1) | ForEach-Object { $rd.GetName($_) }
  $zeilen = New-Object System.Collections.Generic.List[object]
  while ($rd.Read()) {
    $z = [ordered]@{}
    for ($i = 0; $i -lt $rd.FieldCount; $i++) { $s = Wert $rd $i; if ($s -ne "") { $z[$namen[$i]] = $s } }
    $zeilen.Add($z)
  }
  $rd.Close()
  # Zeilen einzeln ausgeben, damit „Holen … | Where-Object“ jede Zeile prüft (mit „return ,$zeilen“ kam die
  # ganze Liste als ein Stück an und der Filter liess nichts durch: erster Lauf 29.11.2026 ohne Aufträge und Lager)
  return $zeilen.ToArray()
}
function Feld($z, [string]$n) { if ($z.Contains($n)) { return [string]$z[$n] } else { return "" } }
function AbTag($z, [string]$n, [int]$tage) {
  $s = Feld $z $n
  if ($s.Length -lt 10) { return $false }
  return ($s.Substring(0, 10) -ge (Get-Date).AddDays(-$tage).ToString("yyyy-MM-dd"))
}
function Menge([object]$liste, [string]$feld) {
  $h = New-Object 'System.Collections.Generic.HashSet[string]'
  foreach ($z in $liste) { [void]$h.Add((Feld $z $feld)) }
  return ,$h
}

# ---------- Kontrolle (seit 29.11.2026) ----------
# Patrick: „wir müssen hier sicher unterwegs sein“. Nach dem Lesen wird im Gewatec gezählt, wie viele
# Zeilen es mit derselben Einschränkung hat, und mit dem Gelesenen verglichen (nur Zeilen, die das
# Kennfeld wirklich enthalten). So fällt auf, wenn Zeilen fehlen oder leer ankommen, wie beim ersten
# Lauf. Stimmt etwas nicht, wird nichts hochgeladen und kein Abgleich gemacht.
$script:kontrolle = New-Object System.Collections.Generic.List[string]
function Zaehlen($verb, $tr, [string]$name, [string]$wo) {
  try {
    $bef = $verb.CreateCommand(); $bef.Transaction = $tr; $bef.CommandTimeout = 300
    $bef.CommandText = 'SELECT COUNT(*) FROM "DBA"."' + $name + '"' + $(if ($wo) { ' WHERE ' + $wo } else { '' })
    return [int64]$bef.ExecuteScalar()
  } catch { return -1 }
}
function Pruefen($verb, $tr, [string]$name, [object]$zeilen, [string]$wo, [string]$kenn) {
  $soll = Zaehlen $verb $tr $name $wo
  if ($soll -lt 0) { return }   # Zählen geht nicht (z. B. Einschränkung unbekannt): nicht prüfbar
  $ist = 0
  foreach ($z in @($zeilen)) {
    if ($z -is [System.Collections.IDictionary] -and $z.Count -gt 0 -and (-not $kenn -or (Feld $z $kenn) -ne "")) { $ist++ }
  }
  $script:kontrolle.Add(($name, $ist, $soll) -join "`t")
}
# Zusammenhang: z. B. jede offene Fälligkeit braucht ihre Auftragsposition
function PruefenBezug([string]$name, [object]$kinder, [string]$feld, [object]$eltern, [string]$elternFeld) {
  $da = Menge $eltern $elternFeld; $soll = 0; $ist = 0
  foreach ($z in @($kinder)) { $w = Feld $z $feld; if (-not $w) { continue }; $soll++; if ($da.Contains($w)) { $ist++ } }
  $script:kontrolle.Add(($name, $ist, $soll) -join "`t")
}

function Tag([int]$tage) { return "'" + (Get-Date).AddDays(-$tage).ToString("yyyy-MM-dd") + "'" }
function LesenPPS {
  $erg = [ordered]@{}
  $offen = 'SELECT f.Auftragsposition FROM "DBA"."vFaelligkeitsposition" f WHERE f.Aktuell = 1 AND f.Erledigt = 0'
  $offenAU = 'SELECT p.Auftrag FROM "DBA"."vAuftragsPosition" p WHERE p.AuftragsPosition IN (' + $offen + ')'
  $verb = New-Object System.Data.Odbc.OdbcConnection("DSN=PPS"); $verb.Open()
  $tr = $verb.BeginTransaction()
  try {
    # Gleiche Auswahl wie im Test vom 29. November 2026 (offenes, dazu die letzten Wochen)
    $F = @(Holen $verb $tr "vFaelligkeitsposition" "Aktuell = 1 AND Erledigt = 0" | Where-Object { (Feld $_ "Aktuell") -eq "1" -and (Feld $_ "Erledigt") -eq "0" })
    $offAP = Menge $F "Auftragsposition"
    # Seit 4.12.2026 (Patrick: „es müssen alle daten drin sein inkl. lieferungen“) zu jeder Auftragsposition
    # mit offenen Fälligkeiten auch die schon erledigten und alle Lieferungen (jedes Alter), damit der
    # Lieferplan im HOFER-ERP gleich aussieht wie im Gewatec (2026006819: 3 Fälligkeiten, 2 Lieferungen)
    $woFA = 'Aktuell = 1 AND Auftragsposition IN (' + $offen + ')'
    $FA = @(Holen $verb $tr "vFaelligkeitsposition" $woFA | Where-Object { (Feld $_ "Aktuell") -eq "1" -and $offAP.Contains((Feld $_ "Auftragsposition")) })
    $erg["vFaelligkeitsposition"] = $FA
    $woLA = 'AuftragsPosition IN (' + $offen + ')'
    $LA = @(Holen $verb $tr "vLieferscheinPosition" $woLA | Where-Object { $offAP.Contains((Feld $_ "AuftragsPosition")) })
    $lkA = Menge $LA "Lieferscheinkopf"
    $kopfA = @{}
    foreach ($z in (Holen $verb $tr "vLieferscheinKopf" ('Lieferscheinkopf IN (SELECT p.Lieferscheinkopf FROM "DBA"."vLieferscheinPosition" p WHERE p.' + $woLA + ')'))) {
      $id = Feld $z "Lieferscheinkopf"; if ($lkA.Contains($id)) { $kopfA[$id] = $z }
    }
    foreach ($z in $LA) {
      $k = $kopfA[(Feld $z "Lieferscheinkopf")]
      if ($k) { $z["LieferscheinIDIntern"] = (Feld $k "LieferscheinIDIntern"); $z["Lieferscheindatum"] = (Feld $k "Lieferscheindatum") }
    }
    $erg["lieferplan_lieferungen"] = $LA
    $AP = @(Holen $verb $tr "vAuftragsPosition" ("Auftrag IN (" + $offenAU + ") OR Auftragsdatum >= " + (Tag 60)))
    $offAU = New-Object 'System.Collections.Generic.HashSet[string]'
    foreach ($z in $AP) { if ($offAP.Contains((Feld $z "AuftragsPosition"))) { [void]$offAU.Add((Feld $z "Auftrag")) } }
    $erg["vAuftragsPosition"] = @($AP | Where-Object { $offAU.Contains((Feld $_ "Auftrag")) -or (AbTag $_ "Auftragsdatum" 60) })
    # Unterpositionen der Auftragspositionen (z. B. einmalige Werkzeugkosten), seit 9.12.2026 (Patrick:
    # „im gewatec haben wir die möglichkeit unterpositionen zu erstellen … beim beliefern von mehreren
    # fälligkeiten pro auftragsposition nur einmal verrechnet“). Der Abgleich hängt sie an die Position.
    $apNr = Menge $erg["vAuftragsPosition"] "AuftragsPosition"
    $woUP = 'AuftragsPosition IN (SELECT p.AuftragsPosition FROM "DBA"."vAuftragsPosition" p WHERE p.Auftrag IN (' + $offenAU + ') OR p.Auftragsdatum >= ' + (Tag 60) + ')'
    $erg["vAuftragsUnterPosition"] = @(Holen $verb $tr "vAuftragsUnterPosition" $woUP | Where-Object { $apNr.Contains((Feld $_ "AuftragsPosition")) })
    $erg["vAuftrag"] = @(Holen $verb $tr "vAuftrag" ("Auftrag IN (" + $offenAU + ") OR Auftragsdatum >= " + (Tag 120)) | Where-Object { $offAU.Contains((Feld $_ "Auftrag")) -or (AbTag $_ "Auftragsdatum" 120) })
    $BK = @(Holen $verb $tr "vBestellung"); $BP = @(Holen $verb $tr "vBestellPosition")
    $neuB = Menge @($BK | Where-Object { AbTag $_ "Bestelldatum" 120 }) "Bestellung"
    $offB = Menge @($BP | Where-Object { (Feld $_ "Erledigt") -eq "0" }) "Bestellung"
    $offBP = Menge @($BP | Where-Object { (Feld $_ "Erledigt") -eq "0" }) "BestellPosition"
    $erg["vBestellung"] = @($BK | Where-Object { $neuB.Contains((Feld $_ "Bestellung")) -or $offB.Contains((Feld $_ "Bestellung")) })
    $erg["vBestellPosition"] = @($BP | Where-Object { (Feld $_ "Erledigt") -eq "0" -or $neuB.Contains((Feld $_ "Bestellung")) })
    # Alle aktuellen Fälligkeiten der offenen Bestellpositionen, auch die erledigten (seit 1.1220.0): so trägt die
    # Bestellung im HOFER-ERP den ganzen Lieferplan, und eine Position ohne offene Fälligkeit ist ausgeliefert
    $woBF = 'Aktuell = 1 AND BestellPosition IN (SELECT p.BestellPosition FROM "DBA"."vBestellPosition" p WHERE p.Erledigt = 0)'
    $erg["vBestellLieferFaelligkeit"] = @(Holen $verb $tr "vBestellLieferFaelligkeit" $woBF | Where-Object {
      (Feld $_ "Aktuell") -eq "1" -and $offBP.Contains((Feld $_ "BestellPosition")) })
    # Lieferungen der Bestellungen mit Lieferschein des Lieferanten (Patrick 13. Dezember 2026:
    # „die lieferung mit dem lieferscheineintrag müsste im lieferplan ersichtlich sein“; gefunden über die
    # einmalige Suche nach LS 1326111030). Offene Positionen und alles der letzten 60 Tage; den ganzen Verlauf
    # holt einmal der Teil „BlVoll“. Der Server merkt sie sich in gewatec_bestell_lieferungen.
    $woBL = 'Aktuell = 1 AND (BestellPosition IN (SELECT p.BestellPosition FROM "DBA"."vBestellPosition" p WHERE p.Erledigt = 0) OR Lieferdatum >= ' + (Tag 60) + ' OR AktualisierungsDatum >= ' + (Tag 60) + ')'
    $erg["vBestellLieferPosition"] = @(Holen $verb $tr "vBestellLieferPosition" $woBL | Where-Object {
      (Feld $_ "Aktuell") -eq "1" -and ($offBP.Contains((Feld $_ "BestellPosition")) -or (AbTag $_ "Lieferdatum" 60) -or (AbTag $_ "AktualisierungsDatum" 60)) })
    # Lagerbewegungen der letzten 60 Tage (seit 9.12.2026, Patrick: „kannst du aus dem gewatec ziehen, was
    # über die FAs schon gebucht wurde?“). Der Server führt damit den Gewatec-Verlauf nach und hängt die
    # Fertigmeldungen an die Fertigungsaufträge (gewatec_fa_buchungen, sql/gewatec-fa-buchungen.sql)
    $erg["vLagerbewegung"] = @(Holen $verb $tr "vLagerbewegung" ("Buchung >= " + (Tag 60)) | Where-Object { AbTag $_ "Buchung" 60 })
    $erg["vLagerbestand"] = @(Holen $verb $tr "vLagerbestand" "Rest > 0" | Where-Object { $r = 0.0
      [double]::TryParse((Feld $_ "Rest"), [Globalization.NumberStyles]::Float, $kultur, [ref]$r) -and $r -gt 0 })
    # Dazu ältere Lieferscheine, die noch nicht verrechnet sind (Position ohne FaktuDatum): die zählt die
    # Statistik als „Umsatz (geliefert)“ wie die Gewatec-Umsatzentwicklung, und sobald sie verrechnet
    # sind, muss der Abgleich das noch sehen (29.11.2026)
    $offLSK = Menge @(Holen $verb $tr "vLieferscheinPosition" "FaktuDatum IS NULL" | Where-Object { (Feld $_ "FaktuDatum") -eq "" }) "Lieferscheinkopf"
    $woLK = "Lieferscheindatum >= " + (Tag 60) + ' OR Lieferscheinkopf IN (SELECT p.Lieferscheinkopf FROM "DBA"."vLieferscheinPosition" p WHERE p.FaktuDatum IS NULL)'
    $LK = @(Holen $verb $tr "vLieferscheinKopf" $woLK | Where-Object { (AbTag $_ "Lieferscheindatum" 60) -or $offLSK.Contains((Feld $_ "Lieferscheinkopf")) }); $lkNr = Menge $LK "Lieferscheinkopf"
    # $lkNr statt $lk: PowerShell unterscheidet Gross/Klein nicht, $lk überschrieb $LK (29.11.2026 kamen nur Nummern an)
    $erg["vLieferscheinKopf"] = $LK
    $woLP = 'Lieferscheinkopf IN (SELECT k.Lieferscheinkopf FROM "DBA"."vLieferscheinKopf" k WHERE k.' + $woLK.Replace(" OR Lieferscheinkopf IN", " OR k.Lieferscheinkopf IN") + ')'
    $erg["vLieferscheinPosition"] = @(Holen $verb $tr "vLieferscheinPosition" $woLP | Where-Object { $lkNr.Contains((Feld $_ "Lieferscheinkopf")) })
    $RK = @(Holen $verb $tr "vRechnungskopf" ("Rechnungsdatum >= " + (Tag 60)) | Where-Object { AbTag $_ "Rechnungsdatum" 60 }); $rkNr = Menge $RK "Rechnungskopf"
    $erg["vRechnungskopf"] = $RK
    $erg["vRechnungsposition"] = @(Holen $verb $tr "vRechnungsposition" ('Rechnungskopf IN (SELECT k.Rechnungskopf FROM "DBA"."vRechnungskopf" k WHERE k.Rechnungsdatum >= ' + (Tag 60) + ')') | Where-Object { $rkNr.Contains((Feld $_ "Rechnungskopf")) })
    $erg["vReEingangBe"] = @(Holen $verb $tr "vReEingangBe" ("buchung >= " + (Tag 60)) | Where-Object { AbTag $_ "buchung" 60 })
    $erg["vKundenLieferanschrift"] = @(Holen $verb $tr "vKundenLieferanschrift")
    $erg["vKundenRechnungsanschrift"] = @(Holen $verb $tr "vKundenRechnungsanschrift")
    $erg["vArtikel"] = @(Holen $verb $tr "vArtikel" ("ErstellungsDatum >= " + (Tag 60)) | Where-Object { AbTag $_ "ErstellungsDatum" 60 })
    $d60 = Tag 60
    Pruefen $verb $tr "vFaelligkeitsposition" $FA $woFA "Auftragsposition"
    PruefenBezug "Auftragspositionen zu offenen Fälligkeiten" $F "Auftragsposition" $erg["vAuftragsPosition"] "AuftragsPosition"
    PruefenBezug "Aufträge zu Auftragspositionen" $erg["vAuftragsPosition"] "Auftrag" $erg["vAuftrag"] "Auftrag"
    Pruefen $verb $tr "vLieferscheinKopf" $LK $woLK "Lieferscheinkopf"
    Pruefen $verb $tr "vLieferscheinPosition" $erg["vLieferscheinPosition"] $woLP "Lieferscheinkopf"
    Pruefen $verb $tr "vRechnungskopf" $RK ("Rechnungsdatum >= " + $d60) "Rechnungskopf"
    Pruefen $verb $tr "vRechnungsposition" $erg["vRechnungsposition"] ('Rechnungskopf IN (SELECT k.Rechnungskopf FROM "DBA"."vRechnungskopf" k WHERE k.Rechnungsdatum >= ' + $d60 + ')') "Rechnungskopf"
    Pruefen $verb $tr "vArtikel" $erg["vArtikel"] ("ErstellungsDatum >= " + $d60) "ArtikelID"
    Pruefen $verb $tr "vKundenLieferanschrift" $erg["vKundenLieferanschrift"] "" ""
    Pruefen $verb $tr "vKundenRechnungsanschrift" $erg["vKundenRechnungsanschrift"] "" ""
    Pruefen $verb $tr "vBestellung" $BK "" "Bestellung"
    Pruefen $verb $tr "vBestellPosition" $BP "" "BestellPosition"
    # Eingescannte FAs an den Artikeln (DokuTyp 5 = Fertigungsaufträge, Modul 1 = Artikel).
    # Kommt nicht in gewatec_roh, sondern als Liste fas.txt für das Hochladen unten.
    $code = @{}
    foreach ($z in (Holen $verb $tr "vIMSArtikel")) { $code[(Feld $z "ArtikelID")] = (Feld $z "Code") }
    $fa = New-Object System.Collections.Generic.List[string]
    foreach ($z in (Holen $verb $tr "vDoku" "DokuTyp = 5 AND Modul = 1")) {
      if ((Feld $z "DokuTyp") -ne "5" -or (Feld $z "ModulName") -ne "Artikel") { continue }
      $c = $code[(Feld $z "Referenz")]; if (-not $c) { continue }
      $fa.Add(((Feld $z "Doku"), $c, (Feld $z "QuellKriterium1"), (Feld $z "Datum"), (Feld $z "PathFilename"), (Feld $z "Extension"), (Feld $z "Groesse")) -join "`t")
    }
    $script:faZeilen = $fa
    # Materialzertifikate an Bestellungen (Wunsch Patrick 30. November 2026: „wir haben im gewatec bei den
    # bestellungen auch rohmaterialzertifikate angefügt“). Hängt im Gewatec an der Bestellung oder an einer
    # Bestellposition (ModulName mit „Bestell“); Referenz = interne Nummer, daraus BestellIDIntern (= be_nr im ERP).
    $beNr = @{}; foreach ($z in $BK) { $beNr[(Feld $z "Bestellung")] = (Feld $z "BestellIDIntern") }
    $bpNr = @{}; foreach ($z in $BP) { $bpNr[(Feld $z "BestellPosition")] = @((Feld $z "BestellIDIntern"), (Feld $z "BestellPosNr")) }
    $zert = New-Object System.Collections.Generic.List[string]
    $module = @{}
    foreach ($z in (Holen $verb $tr "vDoku" "ModulName LIKE '%Bestell%'")) {
      $m = Feld $z "ModulName"; $module[$m] = 1 + [int]$module[$m]
      if ($m -notmatch "Bestell") { continue }
      $ref = Feld $z "Referenz"; $nr = ""; $pos = ""
      if ($m -match "Pos" -and $bpNr.ContainsKey($ref)) { $nr = $bpNr[$ref][0]; $pos = $bpNr[$ref][1] }
      elseif ($beNr.ContainsKey($ref)) { $nr = $beNr[$ref] }
      elseif ($bpNr.ContainsKey($ref)) { $nr = $bpNr[$ref][0]; $pos = $bpNr[$ref][1] }
      if (-not $nr) { continue }
      $zert.Add(((Feld $z "Doku"), $nr, $pos, (Feld $z "Datum"), (Feld $z "PathFilename"), (Feld $z "Extension"), (Feld $z "Groesse"), (Feld $z "QuellKriterium1")) -join "`t")
    }
    $script:zertZeilen = $zert
    # Zertifikate der Prüfmittel (Wunsch Patrick 10. Dezember 2026: „die zertifikate von den Prüfmittel
    # holen und den prüfmitteln hinzufügen“). Hängen im Gewatec an „Prüfmittelverwaltung“ (Nr. in
    # QuellKriterium1) oder „Prüfmittelüberwachung“ (dort Datum in QuellKriterium1, Nr. im DokumentName).
    $pmz = New-Object System.Collections.Generic.List[string]
    foreach ($z in (Holen $verb $tr "vDoku" "ModulName LIKE 'Pr%fmittel%'")) {
      if ((Feld $z "ModulName") -notmatch "^Pr.fmittel") { continue }
      $nr = ""
      foreach ($k in @((Feld $z "QuellKriterium1"), (Feld $z "DokumentName"))) { if ($k.Trim() -match '^\d{2}\.\d{2,5}([ -]?[A-Za-z])?$') { $nr = $k.Trim(); break } }
      $pmz.Add(((Feld $z "Doku"), $nr, (Feld $z "DokuTypText"), (Feld $z "Datum"), (Feld $z "PathFilename"), (Feld $z "Extension"),
        (Feld $z "Groesse"), (Feld $z "DokumentName"), (Feld $z "GueltigBis"), (Feld $z "ModulName"), (Feld $z "QuellKriterium1")) -join "`t")
    }
    $script:pmZertZeilen = $pmz
    # Reklamationen (Patrick 15. Dezember 2026: „die daten aus dem reklamationsmanagement von gewatec ins
    # hofer erp übernehmen … alle als abgeschlossen“). Die Reklamationstabellen sind nicht lesbar, nur die
    # angehängten Dokumente (Quellmodul 6001): Nr. in QuellKriterium1, Artikel (Modul 1) und Kunde (2) bzw.
    # Lieferant (3) in Kriterium1. Je Dokument eine Zeile, zusammengefasst über alle Verknüpfungen.
    try {
      $rkPers = @{}
      foreach ($z in (Holen $verb $tr "vDoku" "QuellModul = 6001")) { $rkPers[(Feld $z "Doku")] = (Feld $z "PersName") }
      $rkDok = [ordered]@{}
      foreach ($z in (Holen $verb $tr "vDokuSuche" "Quellmodul = 6001")) {
        if ((Feld $z "Quellmodul") -ne "6001") { continue }
        $doku = Feld $z "Doku"; if (-not $doku) { continue }
        if (-not $rkDok.Contains($doku)) {
          $rkDok[$doku] = @{ nr = (Feld $z "QuellKriterium1").Trim(); art = "kunde"; hoco = ""; teil = ""; partner = ""
            datum = (Feld $z "Datum"); pfad = (Feld $z "PathFilename"); endung = (Feld $z "Extension"); name = (Feld $z "DokumentName")
            orig = (Feld $z "OriginalFileName"); typ = (Feld $z "DokuTypText"); pers = [string]$rkPers[$doku] }
        }
        $e = $rkDok[$doku]
        if ((Feld $z "DokuTypText") -match "Lieferant") { $e.art = "lieferant" }
        switch (Feld $z "Modul") {
          "1" { $e.hoco = (Feld $z "Kriterium1").Trim(); $k3 = (Feld $z "Kriterium3").Trim(); $e.teil = $(if ($k3) { $k3 } else { (Feld $z "Kriterium2").Trim() }) }
          "2" { if (-not $e.partner) { $e.partner = (Feld $z "Kriterium1").Trim() } }
          "3" { $e.partner = (Feld $z "Kriterium1").Trim(); $e.art = "lieferant" }
        }
      }
      $rkz = New-Object System.Collections.Generic.List[string]
      foreach ($k in $rkDok.Keys) {
        $e = $rkDok[$k]; if (-not $e.nr) { continue }
        $rkz.Add((@($k, $e.nr, $e.art, $e.hoco, $e.teil, $e.partner, $e.datum, $e.pfad, $e.endung, $e.name, $e.orig, $e.pers, $e.typ) | ForEach-Object { ([string]$_) -replace "[`t`r`n]", " " }) -join "`t")
      }
      $script:rkZeilen = $rkz
    } catch { Schreibe ("Reklamationen nicht gelesen: " + $_.Exception.Message) }
    # Findet er keine, steht im Protokoll, welche Module es gibt (damit man die Zuordnung nachbessern kann)
    if (-not $zert.Count) { $script:zertModule = (($module.Keys | Sort-Object | ForEach-Object { "$_ ($($module[$_]))" }) -join ", ") }
  } finally { $tr.Rollback(); $verb.Close() }
  return $erg
}

function LesenKalk {
  $erg = [ordered]@{}
  $verb = New-Object System.Data.Odbc.OdbcConnection("DSN=Kalkulation"); $verb.Open()
  $tr = $verb.BeginTransaction()
  try {
    $neuK = "SaveDateTime >= " + (Tag 30) + " OR UnserErstellungsdatum >= " + (Tag 30)
    $KK = @(Holen $verb $tr "tblKLKKopf" $neuK | Where-Object { (AbTag $_ "SaveDateTime" 30) -or (AbTag $_ "UnserErstellungsdatum" 30) })
    $kn = Menge $KK "Kalkulationsnummer"
    $erg["tblKLKKopf"] = $KK
    foreach ($t in @("tblKLKStaffel", "tblKLKStaffelZusatz", "tblKLKAVG", "tblKLKKommentar", "tblKLKTexte")) {
      $woK = 'Kalkulationsnummer IN (SELECT k.Kalkulationsnummer FROM "DBA"."tblKLKKopf" k WHERE ' + $neuK.Replace("SaveDateTime", "k.SaveDateTime").Replace("UnserErstellungsdatum", "k.UnserErstellungsdatum") + ')'
      $erg[$t] = @(Holen $verb $tr $t $woK | Where-Object { $kn.Contains((Feld $_ "Kalkulationsnummer")) })
      Pruefen $verb $tr $t $erg[$t] $woK "Kalkulationsnummer"
    }
    Pruefen $verb $tr "tblKLKKopf" $KK $neuK "Kalkulationsnummer"
  } finally { $tr.Rollback(); $verb.Close() }
  return $erg
}

# ---------- Einmalige Suche nach Texten (Patrick 30. November 2026) ----------
# „in den arbeitsplänen von gewatec stehen unter der ersten zeile informationen“
# (z. B. „Mat.-Attest beilegen“), „unbedingt suchen, aber noch nicht einfügen …
# wir müssen das analysieren und geeignete felder bauen“. Sucht in allen Text-
# Spalten aller Tabellen beider Verbindungen nach den Wörtern in $SUCHWOERTER,
# NUR LESEND, je Lauf höchstens 12 Minuten, merkt sich, was schon durchsucht
# ist (gewatec-suche-stand.txt), Treffer in gewatec-suche-treffer.txt. Ist alles
# durchsucht, entsteht gewatec-suche.fertig und die Suche läuft nie mehr.
# Die Treffer gehen als Quelle „suche_texte“ in gewatec_roh (nur zum Ansehen).
$SUCHWOERTER = @("attest", "beilegen", "verpack")
function SucheTexte {
  # Zweiter Durchgang (eigene Dateien): der Lesezugang darf nur die Ansichten (v…),
  # nicht die Tabellen (tbl…), darum jetzt auch alle Ansichten; „keine Berechtigung“
  # zählt nicht als Treffer und steht nur noch als Zahl im Stand
  $standS = Join-Path $ordnerHier "gewatec-suche2-stand.txt"
  $trefferS = Join-Path $ordnerHier "gewatec-suche2-treffer.txt"
  $verbotenS = Join-Path $ordnerHier "gewatec-suche2-verboten.txt"
  $utf8 = New-Object System.Text.UTF8Encoding($false)
  $erledigt = New-Object 'System.Collections.Generic.HashSet[string]'
  if (Test-Path $standS) { foreach ($l in [IO.File]::ReadAllLines($standS, [Text.Encoding]::UTF8)) { [void]$erledigt.Add($l) } }
  $start = Get-Date; $offen = 0
  $gesperrt = New-Object 'System.Collections.Generic.HashSet[string]'
  if (Test-Path $verbotenS) { foreach ($l in [IO.File]::ReadAllLines($verbotenS, [Text.Encoding]::UTF8)) { [void]$gesperrt.Add($l) } }
  foreach ($dsn in @("PPS", "Kalkulation")) {
    $verb = New-Object System.Data.Odbc.OdbcConnection("DSN=$dsn"); $verb.Open()
    $tr = $verb.BeginTransaction()
    try {
      $tabellen = @{}
      foreach ($r in $verb.GetSchema("Tables").Rows) { if ([string]$r["TABLE_TYPE"] -match "^(TABLE|VIEW)$") { $tabellen[[string]$r["TABLE_SCHEM"] + "." + [string]$r["TABLE_NAME"]] = $true } }
      $spalten = @($verb.GetSchema("Columns").Rows | Where-Object {
        $groesse = 0; [void][int64]::TryParse([string]$_["COLUMN_SIZE"], [ref]$groesse)
        $tabellen.ContainsKey([string]$_["TABLE_SCHEM"] + "." + [string]$_["TABLE_NAME"]) -and ([string]$_["TYPE_NAME"]) -match "char|text|clob|string" -and
        ($groesse -ge 20 -or $groesse -le 0) })
      # Arbeitsplan, Arbeitsgang, Texte zuerst
      $spalten = @($spalten | Sort-Object @{ Expression = { if ([string]$_["TABLE_NAME"] -match "arbeit|text|besch|plan|pos") { 0 } else { 1 } } }, @{ Expression = { [string]$_["TABLE_NAME"] } })
      foreach ($c in $spalten) {
        $schema = [string]$c["TABLE_SCHEM"]; $tab = [string]$c["TABLE_NAME"]; $sp = [string]$c["COLUMN_NAME"]
        $kenn = "$dsn|$schema|$tab|$sp"
        if ($erledigt.Contains($kenn) -or $gesperrt.Contains("$schema.$tab")) { continue }
        if (((Get-Date) - $start).TotalMinutes -ge 12) { $offen++; continue }
        $wo = (@($SUCHWOERTER | ForEach-Object { '"' + $sp + '" LIKE ' + "'%" + $_ + "%'" })) -join " OR "
        try {
          $bef = $verb.CreateCommand(); $bef.Transaction = $tr; $bef.CommandTimeout = 120
          $bef.CommandText = 'SELECT TOP 5 "' + $sp + '" FROM "' + $schema + '"."' + $tab + '" WHERE ' + $wo
          $rd = $bef.ExecuteReader()
          $bsp = New-Object System.Collections.Generic.List[string]
          while ($rd.Read()) { $t = [string](Wert $rd 0); $t = $t.Replace("`r", "").Replace("`n", " / "); $bsp.Add($t) }
          $rd.Close()
          if ($bsp.Count) {
            $zeile = @{ dsn = $dsn; tabelle = "$schema.$tab"; spalte = $sp; typ = [string]$c["TYPE_NAME"]; beispiele = @($bsp | ForEach-Object { if ($_.Length -gt 400) { $_.Substring(0, 400) } else { $_ } }) }
            [IO.File]::AppendAllText($trefferS, (ConvertTo-Json -InputObject $zeile -Compress -Depth 3) + "`n", $utf8)
          }
        } catch {
          if ($_.Exception.Message -match "ermission|Berechtigung") { [IO.File]::AppendAllText($verbotenS, "$schema.$tab`n", $utf8); [void]$gesperrt.Add("$schema.$tab") }
          else { [IO.File]::AppendAllText($trefferS, (ConvertTo-Json -InputObject @{ dsn = $dsn; tabelle = "$schema.$tab"; spalte = $sp; fehler = $_.Exception.Message } -Compress) + "`n", $utf8) }
        }
        [IO.File]::AppendAllText($standS, $kenn + "`n", $utf8); [void]$erledigt.Add($kenn)
      }
    } finally { $tr.Rollback(); $verb.Close() }
  }
  $treffer = @()
  if (Test-Path $trefferS) { $treffer = @([IO.File]::ReadAllLines($trefferS, [Text.Encoding]::UTF8) | Where-Object { $_ } | ForEach-Object { $_ | ConvertFrom-Json }) }
  $verboten = 0; if (Test-Path $verbotenS) { $verboten = @([IO.File]::ReadAllLines($verbotenS, [Text.Encoding]::UTF8) | Where-Object { $_ } | Sort-Object -Unique).Count }
  $status = @{ stand = 2; ohne_recht = $verboten; fertig = ($offen -eq 0); durchsucht = $erledigt.Count; offen = $offen; woerter = ($SUCHWOERTER -join ", "); am = (Get-Date).ToString("yyyy-MM-dd HH:mm") }
  $alle = @($status) + $treffer
  [IO.File]::WriteAllText((Join-Path $Ziel "suche_texte.000.json"), (ConvertTo-Json -InputObject $alle -Compress -Depth 4), $utf8)
  if ($offen -eq 0) { Set-Content -Path (Join-Path $ordnerHier "gewatec-suche2.fertig") -Value (Get-Date -Format o) -Encoding UTF8 }
}

# Einmal alle Arbeitsgänge der Kalkulation mit mehrzeiliger Beschreibung (tblKLKAVG),
# zum Auswerten der Zusatztexte (Attest, Prüfprotokoll, Verpackung …), Patrick
# 30. November 2026: „noch nicht einfügen … analysieren und geeignete felder bauen“.
# Quelle „suche_avg“ in gewatec_roh; danach gewatec-avg.hochgeladen, dann nie mehr.
function AvgTexte {
  if (Test-Path (Join-Path $ordnerHier "gewatec-avg.hochgeladen")) { return }
  $utf8 = New-Object System.Text.UTF8Encoding($false)
  $verb = New-Object System.Data.Odbc.OdbcConnection("DSN=Kalkulation"); $verb.Open()
  $tr = $verb.BeginTransaction()
  try {
    $z = @(Holen $verb $tr "tblKLKAVG" 'LOCATE("Beschreibung", CHAR(10)) > 0 OR LOCATE("Beschreibung", CHAR(13)) > 0' |
      Where-Object { (Feld $_ "Beschreibung") -match "[`r`n]" })
  } finally { $tr.Rollback(); $verb.Close() }
  $k = 0
  if ($z.Count -eq 0) { [IO.File]::WriteAllText((Join-Path $Ziel "suche_avg.000.json"), "[]", $utf8) }
  for ($i = 0; $i -lt $z.Count; $i += 400) {
    $json = ConvertTo-Json -InputObject @($z[$i..([Math]::Min($i + 399, $z.Count - 1))]) -Compress -Depth 3
    [IO.File]::WriteAllText((Join-Path $Ziel ("suche_avg." + $k.ToString("000") + ".json")), $json, $utf8)
    $k++
  }
}

# Einmal: die Arbeitsgang-Texte so lesen, wie der Crystal-Report „F_Fertigungsauftrag“
# sie holt (Ansicht viewREPGPPSWOOPText, Feld Text je Zeile; dazu viewRepGPPSFA).
# Patrick 30. November 2026 schickte das Bild des Berichts: „dort würde alles richtig
# erkannt“. Nur lesen, nichts einfügen. Quelle „suche_woop“ in gewatec_roh; zuerst
# steht je Datenquelle, ob die Ansicht da und lesbar ist. Danach gewatec-woop.hochgeladen.
function WoopTexte {
  if (Test-Path (Join-Path $ordnerHier "gewatec-woop.hochgeladen")) { return }
  $utf8 = New-Object System.Text.UTF8Encoding($false)
  $befund = New-Object System.Collections.Generic.List[object]
  $dsns = @("PPS", "Kalkulation")
  try { $dsns += @(Get-OdbcDsn -Platform "32-bit" -ErrorAction Stop | ForEach-Object { $_.Name }) } catch { }
  $dsns = @($dsns | Select-Object -Unique)
  $befund.Add([ordered]@{ art = "dsns"; namen = ($dsns -join ", ") })
  $k = 0
  foreach ($dsn in $dsns) {
    $verb = $null
    try { $verb = New-Object System.Data.Odbc.OdbcConnection("DSN=$dsn"); $verb.Open() }
    catch { $befund.Add([ordered]@{ art = "verbindung"; dsn = $dsn; fehler = $_.Exception.Message }); continue }
    try {
      foreach ($r in @($verb.GetSchema("Tables").Rows | Where-Object { [string]$_["TABLE_NAME"] -match "WOOPText|viewRepGPPSFA|WorkorderOperation" })) {
        $voll = '"' + [string]$r["TABLE_SCHEM"] + '"."' + [string]$r["TABLE_NAME"] + '"'
        $b = [ordered]@{ art = "ansicht"; dsn = $dsn; name = $voll; typ = [string]$r["TABLE_TYPE"] }
        try {
          $bef = $verb.CreateCommand(); $bef.CommandTimeout = 600
          $bef.CommandText = "SELECT * FROM $voll"
          $rd = $bef.ExecuteReader()
          $namen = 0..($rd.FieldCount - 1) | ForEach-Object { $rd.GetName($_) }
          $b.spalten = ($namen -join ", ")
          # Nur die Text-Ansicht ganz, die anderen 30 Zeilen zum Verstehen der Verknüpfung
          $ganz = [string]$r["TABLE_NAME"] -match "WOOPText"
          $teil = New-Object System.Collections.Generic.List[object]; $n = 0
          while ($rd.Read()) {
            $n++
            if (-not $ganz -and $n -gt 30) { continue }
            $z = [ordered]@{ q = $voll }
            for ($i = 0; $i -lt $rd.FieldCount; $i++) { $s = Wert $rd $i; if ($s -ne "") { $z[$namen[$i]] = $s } }
            $teil.Add($z)
            if ($teil.Count -ge 3000) {
              [IO.File]::WriteAllText((Join-Path $Ziel ("suche_woop." + (++$k).ToString("000") + ".json")), (ConvertTo-Json -InputObject $teil.ToArray() -Compress -Depth 3), $utf8)
              $teil.Clear()
            }
          }
          $rd.Close(); $b.zeilen = $n
          if ($teil.Count) { [IO.File]::WriteAllText((Join-Path $Ziel ("suche_woop." + (++$k).ToString("000") + ".json")), (ConvertTo-Json -InputObject $teil.ToArray() -Compress -Depth 3), $utf8) }
        } catch { $b.fehler = $_.Exception.Message }
        $befund.Add($b)
      }
    } catch { $befund.Add([ordered]@{ art = "liste"; dsn = $dsn; fehler = $_.Exception.Message }) }
    finally { try { $verb.Close() } catch { } }
  }
  # Befund als erstes Stück (000), damit es mit p_neu zuerst ankommt
  [IO.File]::WriteAllText((Join-Path $Ziel "suche_woop.000.json"), (ConvertTo-Json -InputObject @($befund.ToArray()) -Compress -Depth 3), $utf8)
}

# Einmal: Überblick über alle Dokumente im Gewatec (vDoku), weil die Suche nach Zertifikaten an
# Bestellungen (ModulName mit „Bestell“) nichts fand (Patrick 10. Dezember 2026: „hol die zertifikate“).
# Je DokuTyp/Modul/ModulName/Endung die Anzahl und drei Beispiele, dazu alle Tabellen/Ansichten mit
# Doku, Zert, Attest oder Anhang im Namen (kleine ganz). Nur lesen. Quelle „suche_doku“ in gewatec_roh;
# danach gewatec-doku.hochgeladen, dann nie mehr.
function Abfrage($verb, $tr, [string]$sql) {
  $bef = $verb.CreateCommand(); $bef.Transaction = $tr; $bef.CommandTimeout = 300; $bef.CommandText = $sql
  $rd = $bef.ExecuteReader()
  $namen = 0..($rd.FieldCount - 1) | ForEach-Object { $rd.GetName($_) }
  $zeilen = New-Object System.Collections.Generic.List[object]
  while ($rd.Read()) {
    $z = [ordered]@{}
    for ($i = 0; $i -lt $rd.FieldCount; $i++) { $w = Wert $rd $i; if ($w -ne "") { $z[$namen[$i]] = $(if ($w.Length -gt 300) { $w.Substring(0, 300) } else { $w }) } }
    $zeilen.Add($z)
  }
  $rd.Close()
  return $zeilen.ToArray()
}
# Einmalige Suche (Patrick 13. Dezember 2026, Bestellung 2026008793): Wo legt das Gewatec die
# Lieferungen einer Bestellung mit Lieferschein ab (Fenster „Bestellung: Lieferplan“, Rohmaterial
# ohne Lagerbuchung)? Sucht in allen Ansichten nach der Lieferschein-Nr. 1326111030 und listet die
# Ansichten mit Liefer/Eingang/Avis/Bestell im Namen samt Spalten. NUR LESEND, je Lauf höchstens
# 12 Minuten, merkt sich den Stand. Quelle „suche_belief“ in gewatec_roh; danach nie mehr.
$BELIEF_NR = "1326111030"
function SucheBestellLieferung {
  $utf8 = New-Object System.Text.UTF8Encoding($false)
  $standS = Join-Path $ordnerHier "gewatec-belief3-stand.txt"
  $trefferS = Join-Path $ordnerHier "gewatec-belief3-treffer.txt"
  $erledigt = New-Object 'System.Collections.Generic.HashSet[string]'
  if (Test-Path $standS) { foreach ($l in [IO.File]::ReadAllLines($standS, [Text.Encoding]::UTF8)) { [void]$erledigt.Add($l) } }
  $start = Get-Date; $offen = 0; $ansichten = @(); $spalten = @(); $quelle = ""
  $verb = New-Object System.Data.Odbc.OdbcConnection("DSN=PPS"); $verb.Open()
  $tr = $verb.BeginTransaction()
  try {
    # Spalten aller Ansichten aus dem Katalog der Datenbank (SYS.SYSCOLUMNS). GetSchema("Tables")
    # lieferte hier in zwei Läufen keine einzige Ansicht; als Rückfall GetSchema("Views") + SELECT-Aufbau
    $spalten = New-Object System.Collections.Generic.List[object]
    $quelle = ""
    try {
      $bef = $verb.CreateCommand(); $bef.Transaction = $tr; $bef.CommandTimeout = 120
      $bef.CommandText = 'SELECT creator, tname, cname, coltype FROM SYS.SYSCOLUMNS WHERE tname LIKE ''v%'' AND creator NOT IN (''SYS'',''dbo'',''rs_systabgroup'')'
      $rd = $bef.ExecuteReader()
      while ($rd.Read()) {
        $ct = [string]$rd.GetValue(3)
        $spalten.Add(@{ s = [string]$rd.GetValue(0); t = [string]$rd.GetValue(1); c = [string]$rd.GetValue(2);
          typ = $(if ($ct -match "(?i)char|text") { "String" } elseif ($ct -match "(?i)int|numeric|decimal|double|float") { "Int" } else { $ct }) })
      }
      $rd.Close(); $quelle = "syscolumns"
    } catch { $quelle = "syscolumns-fehler: " + $_.Exception.Message }
    if ($spalten.Count -eq 0) {
      $namen0 = @()
      try { foreach ($r in $verb.GetSchema("Views").Rows) { $namen0 += ,@([string]$r["TABLE_SCHEM"], [string]$r["TABLE_NAME"]) } } catch { }
      foreach ($r in $verb.GetSchema("Tables").Rows) { if ([string]$r["TABLE_NAME"] -like "v*") { $namen0 += ,@([string]$r["TABLE_SCHEM"], [string]$r["TABLE_NAME"]) } }
      $quelle += " / getschema " + $namen0.Count
      foreach ($n in $namen0) {
        $schema = $n[0]; $tab = $n[1]
        if (@('SYS','dbo','rs_systabgroup','SA_DEBUG','EXTENV_MAIN','EXTENV_WORKER') -contains $schema) { continue }
        try {
          $bef = $verb.CreateCommand(); $bef.Transaction = $tr; $bef.CommandTimeout = 60
          $bef.CommandText = 'SELECT * FROM "' + $schema + '"."' + $tab + '"'
          $rd = $bef.ExecuteReader([System.Data.CommandBehavior]::SchemaOnly)
          for ($i = 0; $i -lt $rd.FieldCount; $i++) { $spalten.Add(@{ s = $schema; t = $tab; c = $rd.GetName($i); typ = $rd.GetFieldType($i).Name }) }
          $rd.Close()
        } catch { }
      }
    }
    foreach ($g in @($spalten | Group-Object { $_.s + "." + $_.t })) {
      if ($g.Name -match "(?i)liefer|eingang|avis|bestell|waren") { $ansichten += @{ ansicht = $g.Name; spalten = (@($g.Group | ForEach-Object { $_.c }) -join ", ") } }
    }
    foreach ($c in $spalten) {
      $schema = $c.s; $tab = $c.t; $sp = $c.c; $typ = $c.typ
      $text = $typ -eq "String"
      $zahl = $typ -match "Int|Decimal|Double|Single" -and $tab -match "(?i)liefer|eingang|avis|bestell|waren"
      if (-not ($text -or $zahl)) { continue }
      $kenn = "$schema|$tab|$sp"
      if ($erledigt.Contains($kenn)) { continue }
      if (((Get-Date) - $start).TotalMinutes -ge 12) { $offen++; continue }
      try {
        $bef = $verb.CreateCommand(); $bef.Transaction = $tr; $bef.CommandTimeout = 120
        $wo = if ($text) { '"' + $sp + '" LIKE ' + "'%" + $BELIEF_NR + "%'" } else { '"' + $sp + '" = ' + $BELIEF_NR }
        $bef.CommandText = 'SELECT TOP 3 * FROM "' + $schema + '"."' + $tab + '" WHERE ' + $wo
        $rd = $bef.ExecuteReader()
        $bsp = @()
        while ($rd.Read()) { $z = [ordered]@{}; for ($i = 0; $i -lt $rd.FieldCount; $i++) { $w = Wert $rd $i; if ($w -ne "") { $z[$rd.GetName($i)] = $w } }; $bsp += $z }
        $rd.Close()
        if ($bsp.Count) { [IO.File]::AppendAllText($trefferS, (ConvertTo-Json -InputObject @{ ansicht = "$schema.$tab"; spalte = $sp; zeilen = $bsp } -Compress -Depth 4) + "`n", $utf8) }
      } catch { }
      [IO.File]::AppendAllText($standS, $kenn + "`n", $utf8); [void]$erledigt.Add($kenn)
    }
  } finally { $tr.Rollback(); $verb.Close() }
  $treffer = @()
  if (Test-Path $trefferS) { $treffer = @([IO.File]::ReadAllLines($trefferS, [Text.Encoding]::UTF8) | Where-Object { $_ } | ForEach-Object { $_ | ConvertFrom-Json }) }
  $alle = @(@{ art = "stand"; fertig = ($offen -eq 0); offen = $offen; durchsucht = $erledigt.Count; spalten = $spalten.Count; quelle = $quelle; nr = $BELIEF_NR; am = (Get-Date).ToString("yyyy-MM-dd HH:mm") }) +
    @($ansichten | ForEach-Object { @{ art = "ansicht"; ansicht = $_.ansicht; spalten = $_.spalten } }) + @($treffer | ForEach-Object { @{ art = "treffer"; t = $_ } })
  [IO.File]::WriteAllText((Join-Path $Ziel "suche_belief.000.json"), (ConvertTo-Json -InputObject $alle -Compress -Depth 6), $utf8)
  if ($offen -eq 0) { Set-Content -Path (Join-Path $ordnerHier "gewatec-belief3.fertig") -Value (Get-Date -Format o) -Encoding UTF8 }
}

# Einmal alle Lieferungen der Bestellungen (vBestellLieferPosition, seit 13.12.2026) als „suche_blvoll“,
# damit auch erledigte Bestellungen ihre Lieferungen zeigen; danach gewatec-blvoll.hochgeladen, nie mehr.
function BlVoll {
  $utf8 = New-Object System.Text.UTF8Encoding($false)
  $verb = New-Object System.Data.Odbc.OdbcConnection("DSN=PPS"); $verb.Open()
  $tr = $verb.BeginTransaction()
  try { $z = @(Holen $verb $tr "vBestellLieferPosition" "Aktuell = 1" | Where-Object { (Feld $_ "Aktuell") -eq "1" }) }
  finally { $tr.Rollback(); $verb.Close() }
  if ($z.Count -eq 0) { [IO.File]::WriteAllText((Join-Path $Ziel "suche_blvoll.000.json"), "[]", $utf8); return }
  $k = 0
  for ($i = 0; $i -lt $z.Count; $i += 2000) {
    $json = ConvertTo-Json -InputObject @($z[$i..([Math]::Min($i + 1999, $z.Count - 1))]) -Compress -Depth 3
    [IO.File]::WriteAllText((Join-Path $Ziel ("suche_blvoll." + $k.ToString("000") + ".json")), $json, $utf8)
    $k++
  }
}

function DokuUeberblick {
  if (Test-Path (Join-Path $ordnerHier "gewatec-doku.hochgeladen")) { return }
  $utf8 = New-Object System.Text.UTF8Encoding($false)
  $befund = New-Object System.Collections.Generic.List[object]
  $verb = New-Object System.Data.Odbc.OdbcConnection("DSN=PPS"); $verb.Open()
  $tr = $verb.BeginTransaction()
  try {
    # Ganz lesen dauerte über 10 Minuten (erster Versuch 10.12.2026), darum im Gewatec zählen
    # und je Gruppe nur die drei neusten Zeilen holen
    $gruppen = @(Abfrage $verb $tr 'SELECT DokuTyp, Modul, ModulName, Extension, COUNT(*) AS Anzahl, MIN(Doku) AS VonDoku, MAX(Doku) AS BisDoku FROM "DBA"."vDoku" GROUP BY DokuTyp, Modul, ModulName, Extension')
    foreach ($g in $gruppen) {
      $wo = @()
      foreach ($n in @("DokuTyp", "Modul")) { $w = Feld $g $n; $wo += $(if ($w -eq "") { "$n IS NULL" } elseif ($w -match '^-?\d+$') { "$n = $w" } else { "$n = '" + $w.Replace("'", "''") + "'" }) }
      $e = Feld $g "Extension"; $wo += $(if ($e -eq "") { "Extension IS NULL" } else { "Extension = '" + $e.Replace("'", "''") + "'" })
      $bsp = @()
      try { $bsp = @(Abfrage $verb $tr ('SELECT TOP 3 * FROM "DBA"."vDoku" WHERE ' + ($wo -join " AND ") + ' ORDER BY Doku DESC')) }
      catch { $bsp = @([ordered]@{ fehler = $_.Exception.Message }) }
      $befund.Add([ordered]@{ art = "gruppe"; gruppe = $g; beispiele = $bsp })
    }
    $bef = $verb.CreateCommand(); $bef.Transaction = $tr; $bef.CommandTimeout = 120
    $bef.CommandText = "SELECT table_name FROM SYS.SYSTABLE WHERE table_name LIKE '%Doku%' OR table_name LIKE '%Zert%' OR table_name LIKE '%Attest%' OR table_name LIKE '%Anhang%' OR table_name LIKE '%Dokument%'"
    $namen = New-Object System.Collections.Generic.List[string]
    try { $rd = $bef.ExecuteReader(); while ($rd.Read()) { $namen.Add([string]$rd.GetValue(0)) }; $rd.Close() }
    catch { $befund.Add([ordered]@{ art = "katalog-fehler"; text = $_.Exception.Message }) }
    $befund.Add([ordered]@{ art = "tabellen"; namen = ($namen -join ", ") })
    foreach ($n in $namen) {
      if ($n -eq "vDoku") { continue }
      try {
        $anz = @(Abfrage $verb $tr ('SELECT COUNT(*) AS n FROM "DBA"."' + $n + '"'))[0]["n"]
        $z = @(Abfrage $verb $tr ('SELECT TOP ' + $(if ([int]$anz -le 300) { 300 } else { 5 }) + ' * FROM "DBA"."' + $n + '"'))
        $befund.Add([ordered]@{ art = "tabelle"; name = $n; anzahl = $anz; zeilen = $z })
      } catch { $befund.Add([ordered]@{ art = "tabelle-fehler"; name = $n; text = $_.Exception.Message }) }
    }
  } finally { $tr.Rollback(); $verb.Close() }
  $k = 0; $liste = $befund.ToArray()
  for ($i = 0; $i -lt $liste.Count; $i += 20) {
    $json = ConvertTo-Json -InputObject @($liste[$i..([Math]::Min($i + 19, $liste.Count - 1))]) -Compress -Depth 5
    [IO.File]::WriteAllText((Join-Path $Ziel ("suche_doku." + $k.ToString("000") + ".json")), $json, $utf8)
    $k++
  }
}

# Einmalige Suche (Patrick 15. Dezember 2026: „du hast aus dem kundenstamm die einstellung für
# sammelrechnungen nicht übernommen“): vKundenstamm hat kein Feld dafür, die Tabellen selbst sind
# gesperrt. Darum im Katalog alle Spalten mit Sammel/Faktur/Rechnungsart suchen, dazu die Ansichten,
# die diese Tabellen (oder Kundenstamm/Parameter) lesen, und lesbare davon ganz holen (höchstens
# 600 Zeilen je Ansicht). Nur lesen. Quelle „suche_sammel“ in gewatec_roh; danach gewatec-sammel.hochgeladen.
function SucheSammel {
  $utf8 = New-Object System.Text.UTF8Encoding($false)
  $befund = New-Object System.Collections.Generic.List[object]
  $verb = New-Object System.Data.Odbc.OdbcConnection("DSN=PPS"); $verb.Open()
  $tr = $verb.BeginTransaction()
  try {
    $spalten = @()
    try { $spalten = @(Abfrage $verb $tr "SELECT creator, tname, cname, coltype FROM SYS.SYSCOLUMNS WHERE cname LIKE '%ammel%' OR cname LIKE '%Faktur%' OR cname LIKE '%Rechnungsart%' OR tname LIKE '%Parameter%' OR tname = 'tblKundenstamm'") }
    catch { $befund.Add([ordered]@{ art = "katalog-fehler"; text = $_.Exception.Message }) }
    $befund.Add([ordered]@{ art = "spalten"; zeilen = $spalten })
    $tabellen = @($spalten | ForEach-Object { [string]$_["tname"] } | Sort-Object -Unique)
    $ansichten = New-Object System.Collections.Generic.List[string]
    foreach ($s in $spalten) { $n = [string]$s["tname"]; if ($n -match '^v' -and -not $ansichten.Contains($n)) { $ansichten.Add($n) } }
    foreach ($t in @($tabellen | Where-Object { $_ -match '^tbl' -and ($_ -match 'Kunde|Param|Faktu|Rechnung') })) {
      try {
        foreach ($v in @(Abfrage $verb $tr ("SELECT viewname FROM SYS.SYSVIEWS WHERE viewtext LIKE '%" + $t.Replace("'", "''") + "%'"))) {
          $n = [string]$v["viewname"]; if ($n -and -not $ansichten.Contains($n)) { $ansichten.Add($n) }
        }
      } catch { $befund.Add([ordered]@{ art = "views-fehler"; name = $t; text = $_.Exception.Message }) }
    }
    $befund.Add([ordered]@{ art = "ansichten"; namen = ($ansichten -join ", ") })
    $gelesen = 0
    foreach ($n in $ansichten) {
      if ($gelesen -ge 40) { break }
      try {
        $z = @(Abfrage $verb $tr ('SELECT TOP 600 * FROM "DBA"."' + $n + '"'))
        $befund.Add([ordered]@{ art = "ansicht"; name = $n; anzahl = $z.Count; zeilen = $z }); $gelesen++
      } catch { $befund.Add([ordered]@{ art = "ansicht-fehler"; name = $n; text = $_.Exception.Message }) }
    }
    # Tabellen selbst versuchen (meist gesperrt)
    foreach ($t in @($tabellen | Where-Object { $_ -match '^tbl' -and ($_ -match 'Kunde|Param') })) {
      try { $z = @(Abfrage $verb $tr ('SELECT TOP 3000 * FROM "DBA"."' + $t + '"')); $befund.Add([ordered]@{ art = "tabelle"; name = $t; anzahl = $z.Count; zeilen = $z }) }
      catch { $befund.Add([ordered]@{ art = "tabelle-fehler"; name = $t; text = $_.Exception.Message }) }
    }
  } finally { $tr.Rollback(); $verb.Close() }
  $k = 0; $liste = $befund.ToArray()
  for ($i = 0; $i -lt $liste.Count; $i += 1) {
    $json = ConvertTo-Json -InputObject @($liste[$i..([Math]::Min($i, $liste.Count - 1))]) -Compress -Depth 5
    [IO.File]::WriteAllText((Join-Path $Ziel ("suche_sammel." + $k.ToString("000") + ".json")), $json, $utf8)
    $k++
  }
  if ($k -eq 0) { [IO.File]::WriteAllText((Join-Path $Ziel "suche_sammel.000.json"), "[]", $utf8) }
}

if ($Teil) {
  # Kind-Lauf in 32 Bit: lesen und je Ansicht eine JSON-Datei in $Ziel schreiben
  try {
    $script:faZeilen = $null
    $script:zertZeilen = $null; $script:zertModule = ""
    $script:pmZertZeilen = $null
    if ($Teil -eq "Woop") { WoopTexte; exit 0 }
    if ($Teil -eq "Doku") { DokuUeberblick; exit 0 }
    if ($Teil -eq "BeLief") { SucheBestellLieferung; exit 0 }
    if ($Teil -eq "BlVoll") { BlVoll; exit 0 }
    if ($Teil -eq "Sammel") { SucheSammel; exit 0 }
    if ($Teil -eq "Suche") {
      if (-not (Test-Path (Join-Path $ordnerHier "gewatec-suche2.hochgeladen"))) { SucheTexte }
      AvgTexte; exit 0
    }
    $erg = if ($Teil -eq "PPS") { LesenPPS } else { LesenKalk }
    # Kontrolle als .txt (nicht .json, die werden alle hochgeladen); je Teil eine Datei
    [IO.File]::WriteAllLines((Join-Path $Ziel ("kontrolle-" + $Teil + ".txt")), [string[]]@($script:kontrolle), (New-Object System.Text.UTF8Encoding($false)))
    if ($script:faZeilen) { [IO.File]::WriteAllLines((Join-Path $Ziel "fas.txt"), [string[]]$script:faZeilen, (New-Object System.Text.UTF8Encoding($false))) }
    if ($script:pmZertZeilen) { [IO.File]::WriteAllLines((Join-Path $Ziel "pm-zertifikate.txt"), [string[]]$script:pmZertZeilen, (New-Object System.Text.UTF8Encoding($false))) }
    if ($script:rkZeilen) { [IO.File]::WriteAllLines((Join-Path $Ziel "reklamationen.txt"), [string[]]$script:rkZeilen, (New-Object System.Text.UTF8Encoding($false))) }
    if ($script:zertZeilen) { [IO.File]::WriteAllLines((Join-Path $Ziel "zertifikate.txt"), [string[]]$script:zertZeilen, (New-Object System.Text.UTF8Encoding($false))) }
    if ($script:zertModule) { [IO.File]::WriteAllLines((Join-Path $Ziel "zert-module.txt"), [string[]]@($script:zertModule), (New-Object System.Text.UTF8Encoding($false))) }
    # je Ansicht Stücke zu 400 Zeilen (q.000.json, q.001.json …); so muss der Hauptlauf nichts mehr umwandeln
    $utf8 = New-Object System.Text.UTF8Encoding($false)
    foreach ($q in $erg.Keys) {
      $z = @($erg[$q]); $k = 0
      if ($z.Count -eq 0) { [IO.File]::WriteAllText((Join-Path $Ziel ($q + ".000.json")), "[]", $utf8) }
      for ($i = 0; $i -lt $z.Count; $i += 400) {
        $json = ConvertTo-Json -InputObject @($z[$i..([Math]::Min($i + 399, $z.Count - 1))]) -Compress -Depth 3
        [IO.File]::WriteAllText((Join-Path $Ziel ($q + "." + $k.ToString("000") + ".json")), $json, $utf8)
        $k++
      }
    }
    exit 0
  } catch { Schreibe ("Lesen fehlgeschlagen: " + $_.Exception.Message); exit 1 }
}

# ---------- Hauptlauf ----------
if ($Aus) { Remove-Item -Force $einDatei -ErrorAction SilentlyContinue; Write-Host "Gewatec-Takt auf diesem Rechner ausgeschaltet"; exit 0 }
if ($Jetzt) { Set-Content -Path $einDatei -Value $env:COMPUTERNAME -Encoding UTF8 }
elseif (-not (Test-Path $einDatei)) { exit 0 }
if (-not (Test-Path $einstDatei)) { Schreibe "abgleich-einstellungen.json fehlt"; exit 1 }
$E = Get-Content -Raw -Path $einstDatei -Encoding UTF8 | ConvertFrom-Json
$U = ($E.supabase_url).TrimEnd("/")
$KEY = $E.anon_key

$stand = @{ token = $null; ablauf = 0; auffrischen = $null; zuletzt = $null; abgleich = $null; summen = @{} }
if (Test-Path $standDatei) {
  try {
    $g = Get-Content -Raw -Path $standDatei -Encoding UTF8 | ConvertFrom-Json
    $stand.token = $g.token; $stand.ablauf = [double]$g.ablauf; $stand.auffrischen = $g.auffrischen
    $stand.zuletzt = $g.zuletzt; $stand.abgleich = $g.abgleich
    if ($g.summen) { $g.summen.PSObject.Properties | ForEach-Object { $stand.summen[$_.Name] = [string]$_.Value } }
  } catch { }
}
function StandSichern { try { ($stand | ConvertTo-Json -Depth 4) | Set-Content -Path $standDatei -Encoding UTF8 } catch { } }

# Nur alle 15 Minuten (hofertool.ps1 ruft alle 5 Minuten)
if (-not $Jetzt -and $stand.zuletzt) {
  try { if (((Get-Date) - [datetime]::Parse($stand.zuletzt, $kultur)).TotalMinutes -lt ($TAKT_MIN - 1)) { exit 0 } } catch { }
}
$stand.zuletzt = (Get-Date).ToString("o", $kultur); StandSichern

# Im eigenen Ordner C:\Hofer\Gewatec (gewatec-einrichten.ps1) holt sich das
# Programm einmal pro Stunde selbst die neueste Fassung; gilt ab dem nächsten Lauf.
# Unter C:\Hofer\Abgleich macht das hofertool.ps1.
if (-not (Test-Path (Join-Path $ordnerHier "hofertool.ps1"))) {
  $ich = $MyInvocation.MyCommand.Path
  try {
    if (((Get-Date) - (Get-Item $ich).LastWriteTime).TotalMinutes -ge 60) {
      $neuDatei = Join-Path $env:TEMP "gewatec-takt-neu.ps1"
      Invoke-WebRequest -UseBasicParsing -Uri ("https://raw.githubusercontent.com/HoferTool/hofertool/main/skripte/gewatec-takt.ps1?t=" + (Get-Random)) -OutFile $neuDatei -TimeoutSec 60
      $kopf = (Get-Content -Path $neuDatei -TotalCount 1 -Encoding UTF8)
      if ($kopf -match "^\W*# ====" -and (Get-FileHash $neuDatei).Hash -ne (Get-FileHash $ich).Hash) {
        Copy-Item -Force $neuDatei $ich; Schreibe "Neue Fassung geholt"
      } else { (Get-Item $ich).LastWriteTime = Get-Date }
      Remove-Item -Force $neuDatei -ErrorAction SilentlyContinue
    }
  } catch { }
}

# Echtstart HOFER-ERP am 16.12.2026 05:00: ab 15.12.2026 20:00 (Ortszeit dieses
# PCs) startet kein Lauf mehr, auch nicht mit -Jetzt (Wunsch Patrick 15.12.2026:
# "bis heute abend 20:00 muss er noch laufen"). Die Datenbank sperrt zusätzlich
# ab 20:30 (app_config "gewatec_stopp", sql/gewatec-stopp.sql).
# Steht hinter dem Selbst-Holen, damit eine spätere Fassung das wieder aufheben könnte.
$SCHLUSS = [datetime]::ParseExact("2026-12-15 20:00", "yyyy-MM-dd HH:mm", $kultur)
if ((Get-Date) -ge $SCHLUSS) {
  $stoppDatei = Join-Path $ordnerHier "gewatec-takt.gestoppt"
  if (-not (Test-Path $stoppDatei)) {
    Schreibe "Gewatec-Abgleich beendet (Echtstart HOFER-ERP), es wird nichts mehr hochgeladen"
    Set-Content -Path $stoppDatei -Value (Get-Date).ToString("o", $kultur) -Encoding UTF8
  }
  exit 0
}

function JetztSek { [double]([DateTimeOffset]::UtcNow.ToUnixTimeSeconds()) }
function Anmelden {
  $jetzt = JetztSek
  if ($stand.token -and $stand.ablauf -gt ($jetzt + 120)) { return }
  $antw = $null
  if ($stand.auffrischen) {
    try {
      $antw = Invoke-RestMethod -Method Post -Uri "$U/auth/v1/token?grant_type=refresh_token" -Headers @{ apikey = $KEY } `
        -ContentType "application/json" -Body (@{ refresh_token = $stand.auffrischen } | ConvertTo-Json)
    } catch { $antw = $null }
  }
  if (-not $antw) {
    $antw = Invoke-RestMethod -Method Post -Uri "$U/auth/v1/token?grant_type=password" -Headers @{ apikey = $KEY } `
      -ContentType "application/json" -Body (@{ email = $E.email; password = $E.passwort } | ConvertTo-Json)
  }
  $stand.token = $antw.access_token; $stand.auffrischen = $antw.refresh_token
  $stand.ablauf = (JetztSek) + [double]$antw.expires_in
  StandSichern
}
function Rpc([string]$name, [string]$jsonKoerper) {
  Anmelden
  return Invoke-RestMethod -Method Post -Uri "$U/rest/v1/rpc/$name" -TimeoutSec 600 `
    -Headers @{ apikey = $KEY; Authorization = "Bearer " + $stand.token } -ContentType "application/json; charset=utf-8" `
    -Body ([Text.Encoding]::UTF8.GetBytes($jsonKoerper))
}
function Pruefsumme([string]$text) {
  $sha = [Security.Cryptography.SHA256]::Create()
  return [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($text))).Replace("-", "")
}

# ---------- Eingescannte FAs (G:\Dokumente\pdf\<Nr>.pdf) ----------
# Wunsch Patrick 29. November 2026: die im Gewatec an den Artikeln angehängten
# FA-Scans auch im HOFER-ERP (Artikel → Dokumente). Alle 8'199 (rund 6 GB, auf
# LNX01 genug Platz). Pro Lauf höchstens 8 Minuten, der Rest kommt beim nächsten
# Mal; danach nur noch die neuen. Ablage „zeichnungen“, Ordner gewatec-fa.
# G: fehlt manchmal in der Aufgabe (4. Dezember 2026, „Laufwerk G nicht
# vorhanden“). Dann den Netzpfad nehmen: "fa_ordner" oder "laufwerke"."G" in
# abgleich-einstellungen.json, HKCU:\Network\G oder laufwerke.json (lernt
# dokumente-teile.ps1, solange G: da ist). Join-Path stürzt bei fehlendem
# Laufwerk ab, darum unten [IO.Path]::Combine.
function FaWurzel {
  if ($E.fa_ordner) { return [string]$E.fa_ordner }
  $p = "G:\Dokumente"
  if (Test-Path -LiteralPath "G:\") { return $p }
  $kand = @()
  try { if ($E.laufwerke -and $E.laufwerke.G) { $kand += [string]$E.laufwerke.G } } catch { }
  try { $kand += [string](Get-ItemProperty -Path "HKCU:\Network\G" -ErrorAction Stop).RemotePath } catch { }
  try {
    $lw = Join-Path $ordnerHier "laufwerke.json"
    if (Test-Path -LiteralPath $lw) { $kand += [string]((Get-Content -Raw -LiteralPath $lw -Encoding UTF8 | ConvertFrom-Json).G) }
  } catch { }
  foreach ($k in $kand) { if ($k -and (Test-Path -LiteralPath ($k.TrimEnd("\") + "\Dokumente"))) { return ($k.TrimEnd("\") + "\Dokumente") } }
  return $p
}
$FA_WURZEL = FaWurzel
$faStandDatei = Join-Path $ordnerHier "gewatec-fa-stand.txt"
function FasHochladen([string]$liste) {
  if (-not (Test-Path $liste)) { return }
  if (-not (Test-Path -LiteralPath $FA_WURZEL)) { Schreibe ("FAs: Ordner $FA_WURZEL nicht erreichbar, nächstes Mal wieder"); return }
  $fertig = New-Object 'System.Collections.Generic.HashSet[string]'
  if (Test-Path $faStandDatei) {
    foreach ($l in [IO.File]::ReadAllLines($faStandDatei)) { if ($l) { [void]$fertig.Add($l) } }
  } else {
    # Stand fehlt (neuer Rechner): aus der Datenbank holen, was schon oben ist
    $von = 0
    while ($true) {
      Anmelden
      $r = @(Invoke-RestMethod -Uri ("$U/rest/v1/dokumente?select=dateiname&art=eq.fa&order=dateiname&limit=1000&offset=" + $von) `
        -Headers @{ apikey = $KEY; Authorization = "Bearer " + $stand.token } -TimeoutSec 120)
      foreach ($d in $r) { [void]$fertig.Add(([string]$d.dateiname -replace '\.[^.]*$', '')) }
      if ($r.Count -lt 1000) { break }
      $von += 1000
    }
    [IO.File]::WriteAllLines($faStandDatei, [string[]]@($fertig), (New-Object System.Text.UTF8Encoding($false)))
  }
  $start = Get-Date; $neu = 0; $fehlt = 0
  foreach ($zeile in [IO.File]::ReadAllLines($liste, [Text.Encoding]::UTF8)) {
    $f = $zeile.Split("`t"); if ($f.Count -lt 7) { continue }
    $doku = $f[0]; if ($fertig.Contains($doku)) { continue }
    if (((Get-Date) - $start).TotalMinutes -ge 8) { break }
    $endung = $f[5].ToLower(); if (-not $endung) { $endung = ".pdf" }
    $datei = $null
    foreach ($o in @($endung.TrimStart("."), "pdf", "jpg", "jpeg")) {
      $k = [IO.Path]::Combine($FA_WURZEL, $o, $f[4])
      if (Test-Path -LiteralPath $k) { $datei = $k; break }
    }
    if (-not $datei) { $fehlt++; continue }
    $art = if ($endung -eq ".pdf") { "application/pdf" } elseif ($endung -match "jpe?g") { "image/jpeg" } elseif ($endung -eq ".png") { "image/png" } else { "application/octet-stream" }
    $name = $doku + $endung
    try {
      Anmelden
      $h = @{ apikey = $KEY; Authorization = "Bearer " + $stand.token; "x-upsert" = "true" }
      Invoke-RestMethod -Method Post -Uri "$U/storage/v1/object/zeichnungen/gewatec-fa/$name" -Headers $h -ContentType $art -InFile $datei -TimeoutSec 300 | Out-Null
      $tag = if ($f[3].Length -ge 10) { $f[3].Substring(8, 2) + "." + $f[3].Substring(5, 2) + "." + $f[3].Substring(0, 4) } else { "" }
      $titel = "FA " + $(if ($f[2]) { $f[2] } else { $doku }) + $(if ($tag) { " vom " + $tag } else { "" })
      $zeilenJson = @{ art = "fa"; hoco_nr = $f[1]; titel = $titel; dateiname = $name; notiz = "Gewatec"
        datei_url = "$U/storage/v1/object/public/zeichnungen/gewatec-fa/$name"; groesse = [int64]("0" + $f[6])
        erstellt_am = $(if ($f[3]) { $f[3].Replace(" ", "T") } else { (Get-Date).ToString("s") }) } | ConvertTo-Json -Compress
      try {
        Invoke-RestMethod -Method Post -Uri "$U/rest/v1/dokumente" -TimeoutSec 60 -ContentType "application/json; charset=utf-8" `
          -Headers @{ apikey = $KEY; Authorization = "Bearer " + $stand.token; Prefer = "return=minimal" } `
          -Body ([Text.Encoding]::UTF8.GetBytes($zeilenJson)) | Out-Null
      } catch {
        # 409 = steht schon drin (gleiche Datei), das ist gut
        if (-not ($_.Exception.Message -match "409")) { throw }
      }
      [void]$fertig.Add($doku); Add-Content -Path $faStandDatei -Value $doku -Encoding ASCII
      $neu++
    } catch {
      Schreibe ("FA $name nicht hochgeladen: " + $_.Exception.Message)
      # Datei gesperrt oder kein Zugriff: diese überspringen, die anderen weiter; Serverfehler: aufhören, nächstes Mal weiter
      if ($_.Exception -is [UnauthorizedAccessException] -or $_.Exception -is [IO.IOException] -or $_.Exception.Message -match "Zugriff|verweigert|denied|being used") {
        [void]$fertig.Add($doku); $fehlt++; continue
      }
      break
    }
  }
  if ($neu -gt 0 -or $fehlt -gt 0) { Schreibe ("FAs: $neu hochgeladen" + $(if ($fehlt) { ", $fehlt Dateien nicht gefunden" } else { "" })) }
}

# ---------- Materialzertifikate an Bestellungen (G:\Dokumente\<endung>\<Datei>) ----------
# Wie die FA-Scans: Datei in die Ablage „zeichnungen“ unter gewatec-fa/zert-<BE-Nr>-gw-<Doku>.<endung>,
# Zeile in material_zertifikate (HOFER-ERP → Bestellung, FA, Artikel). Stand in gewatec-zert-stand.txt.
$zertStandDatei = Join-Path $ordnerHier "gewatec-zert-stand.txt"
function ZertifikateHochladen([string]$liste, [string]$moduleDatei) {
  if (-not (Test-Path $liste)) {
    # Einmal am Tag ins Protokoll, welche Module der Gewatec kennt, falls keine Bestellung dabei war
    $tagDatei = Join-Path $ordnerHier "gewatec-zert-module.txt"; $heute = (Get-Date).ToString("yyyy-MM-dd")
    if ((Test-Path $moduleDatei) -and -not ((Test-Path $tagDatei) -and ([IO.File]::ReadAllText($tagDatei).Trim() -eq $heute))) {
      Schreibe ("Zertifikate: keine Dokumente an Bestellungen gefunden. Module im Gewatec: " + [IO.File]::ReadAllText($moduleDatei, [Text.Encoding]::UTF8).Trim())
      [IO.File]::WriteAllText($tagDatei, $heute)
    }
    return
  }
  if (-not (Test-Path -LiteralPath $FA_WURZEL)) { Schreibe ("Zertifikate: Ordner $FA_WURZEL nicht erreichbar, nächstes Mal wieder"); return }
  $fertig = New-Object 'System.Collections.Generic.HashSet[string]'
  if (Test-Path $zertStandDatei) {
    foreach ($l in [IO.File]::ReadAllLines($zertStandDatei)) { if ($l) { [void]$fertig.Add($l) } }
  } else {
    # Stand fehlt: aus der Datenbank holen, was schon oben ist (Pfad endet auf gw-<Doku>.<endung>)
    try {
      Anmelden
      $r = @(Invoke-RestMethod -Uri "$U/rest/v1/material_zertifikate?select=pfad&pfad=like.gewatec-fa/zert-*&limit=20000" `
        -Headers @{ apikey = $KEY; Authorization = "Bearer " + $stand.token } -TimeoutSec 120)
      foreach ($d in $r) { if ([string]$d.pfad -match '-gw-([^/.]+)\.[^/]*$') { [void]$fertig.Add($matches[1]) } }
    } catch { Schreibe ("Zertifikate: Tabelle nicht lesbar (" + $_.Exception.Message + ")"); return }
    [IO.File]::WriteAllLines($zertStandDatei, [string[]]@($fertig), (New-Object System.Text.UTF8Encoding($false)))
  }
  $start = Get-Date; $neu = 0; $fehlt = 0
  foreach ($zeile in [IO.File]::ReadAllLines($liste, [Text.Encoding]::UTF8)) {
    $f = $zeile.Split("`t"); if ($f.Count -lt 7) { continue }
    $doku = $f[0]; if ($fertig.Contains($doku)) { continue }
    if (((Get-Date) - $start).TotalMinutes -ge 4) { break }
    $endung = $f[5].ToLower(); if (-not $endung) { $endung = ".pdf" }
    $datei = $null
    foreach ($o in @($endung.TrimStart("."), "pdf", "jpg", "jpeg")) {
      $k = [IO.Path]::Combine($FA_WURZEL, $o, $f[4])
      if (Test-Path -LiteralPath $k) { $datei = $k; break }
    }
    if (-not $datei) { $fehlt++; continue }
    $art = if ($endung -eq ".pdf") { "application/pdf" } elseif ($endung -match "jpe?g") { "image/jpeg" } elseif ($endung -eq ".png") { "image/png" } else { "application/octet-stream" }
    $nr = ($f[1] -replace '[^\w-]', '')
    # Unter gewatec-fa/, weil das Konto des Abgleichs nur dort in die Ablage schreiben darf
    # (erp/zertifikate/ gab am 30.11.2026 „new row violates row-level security policy“)
    $pfad = "gewatec-fa/zert-$nr-gw-$doku$endung"
    $schritt = "Datei"
    try {
      Anmelden
      $h = @{ apikey = $KEY; Authorization = "Bearer " + $stand.token; "x-upsert" = "true" }
      $schritt = "Ablage"
      Invoke-RestMethod -Method Post -Uri "$U/storage/v1/object/zeichnungen/$pfad" -Headers $h -ContentType $art -InFile $datei -TimeoutSec 300 | Out-Null
      $schritt = "Tabelle"
      $titel = if ($f.Count -ge 8 -and $f[7]) { $f[7] } else { [IO.Path]::GetFileNameWithoutExtension($f[4]) }
      $zeilenJson = @{ be_nr = $f[1]; pos = $(if ($f[2] -match '^\d+$') { [int]$f[2] } else { $null }); name = ($titel + $endung)
        url = "$U/storage/v1/object/public/zeichnungen/$pfad"; pfad = $pfad; notiz = "Gewatec"; erstellt_von = "Gewatec"
        erstellt_am = $(if ($f[3]) { $f[3].Replace(" ", "T") } else { (Get-Date).ToString("s") }) } | ConvertTo-Json -Compress
      $hz = @{ apikey = $KEY; Authorization = "Bearer " + $stand.token; Prefer = "return=minimal" }
      try {
        Invoke-RestMethod -Method Post -Uri "$U/rest/v1/material_zertifikate" -TimeoutSec 60 -ContentType "application/json; charset=utf-8" `
          -Headers $hz -Body ([Text.Encoding]::UTF8.GetBytes($zeilenJson)) | Out-Null
      } catch {
        # 400 (erster Lauf 30.11.2026, Grund unbekannt): Grund ins Protokoll, dann nur mit den nötigsten Feldern nochmals
        if ($_.Exception.Message -notmatch "400") { throw }
        Schreibe ("Zertifikat $doku, erster Versuch: " + $_.ErrorDetails.Message + " / " + $zeilenJson)
        $knapp = @{ be_nr = [string]$f[1]; name = ($titel + $endung); url = "$U/storage/v1/object/public/zeichnungen/$pfad"; pfad = $pfad
          notiz = "Gewatec"; erstellt_von = "Gewatec" } | ConvertTo-Json -Compress
        Invoke-RestMethod -Method Post -Uri "$U/rest/v1/material_zertifikate" -TimeoutSec 60 -ContentType "application/json; charset=utf-8" `
          -Headers $hz -Body ([Text.Encoding]::UTF8.GetBytes($knapp)) | Out-Null
      }
      [void]$fertig.Add($doku); Add-Content -Path $zertStandDatei -Value $doku -Encoding ASCII
      $neu++
    } catch {
      Schreibe ("Zertifikat $doku nicht hochgeladen ($schritt): " + $_.Exception.Message + $(if ($_.ErrorDetails -and $_.ErrorDetails.Message) { " " + $_.ErrorDetails.Message } else { "" }))
      if ($_.Exception -is [UnauthorizedAccessException] -or $_.Exception -is [IO.IOException] -or $_.Exception.Message -match "Zugriff|verweigert|denied|being used") {
        [void]$fertig.Add($doku); $fehlt++; continue
      }
      break
    }
  }
  if ($neu -gt 0 -or $fehlt -gt 0) { Schreibe ("Zertifikate: $neu hochgeladen" + $(if ($fehlt) { ", $fehlt Dateien nicht gefunden" } else { "" })) }
}

# ---------- Zertifikate der Prüfmittel (G:\Dokumente\<endung>\<Datei>) ----------
# Wie die Materialzertifikate: Datei nach zeichnungen/gewatec-fa/pm-<Nr>-gw-<Doku>.<endung>,
# Zeile in pruefmittel_zertifikate (Prüfmittel-Nr. = pruefmittel.nr). Stand in gewatec-pmzert-stand.txt.
# Ohne erkennbare Nr. wird die Datei trotzdem geholt (pm_nr „?“), damit nichts verloren geht.
$pmZertStandDatei = Join-Path $ordnerHier "gewatec-pmzert-stand.txt"
function PmZertifikateHochladen([string]$liste) {
  if (-not (Test-Path $liste)) { return }
  if (-not (Test-Path -LiteralPath $FA_WURZEL)) { Schreibe ("Prüfmittel-Zertifikate: Ordner $FA_WURZEL nicht erreichbar, nächstes Mal wieder"); return }
  $fertig = New-Object 'System.Collections.Generic.HashSet[string]'
  if (Test-Path $pmZertStandDatei) {
    foreach ($l in [IO.File]::ReadAllLines($pmZertStandDatei)) { if ($l) { [void]$fertig.Add($l) } }
  } else {
    try {
      Anmelden
      $r = @(Invoke-RestMethod -Uri "$U/rest/v1/pruefmittel_zertifikate?select=doku&limit=20000" `
        -Headers @{ apikey = $KEY; Authorization = "Bearer " + $stand.token } -TimeoutSec 120)
      foreach ($d in $r) { if ($d.doku) { [void]$fertig.Add([string]$d.doku) } }
    } catch { Schreibe ("Prüfmittel-Zertifikate: Tabelle nicht lesbar (" + $_.Exception.Message + ")"); return }
    [IO.File]::WriteAllLines($pmZertStandDatei, [string[]]@($fertig), (New-Object System.Text.UTF8Encoding($false)))
  }
  $start = Get-Date; $neu = 0; $fehlt = 0
  foreach ($zeile in [IO.File]::ReadAllLines($liste, [Text.Encoding]::UTF8)) {
    $f = $zeile.Split("`t"); if ($f.Count -lt 11) { continue }
    $doku = $f[0]; if (-not $doku -or $fertig.Contains($doku)) { continue }
    if (((Get-Date) - $start).TotalMinutes -ge 5) { break }
    $endung = $f[5].ToLower(); if (-not $endung) { $endung = ".pdf" }
    $datei = $null
    foreach ($o in @($endung.TrimStart("."), "pdf", "jpg", "jpeg")) {
      $k = [IO.Path]::Combine($FA_WURZEL, $o, $f[4])
      if (Test-Path -LiteralPath $k) { $datei = $k; break }
    }
    if (-not $datei) { $fehlt++; continue }
    $art = if ($endung -eq ".pdf") { "application/pdf" } elseif ($endung -match "jpe?g") { "image/jpeg" } elseif ($endung -eq ".png") { "image/png" } else { "application/octet-stream" }
    $nr = $f[1]; if (-not $nr) { $nr = "?" }
    $pfad = "gewatec-fa/pm-" + ($nr -replace '[^\w.-]', '') + "-gw-$doku$endung"
    $schritt = "Datei"
    try {
      Anmelden
      $h = @{ apikey = $KEY; Authorization = "Bearer " + $stand.token; "x-upsert" = "true" }
      $schritt = "Ablage"
      Invoke-RestMethod -Method Post -Uri "$U/storage/v1/object/zeichnungen/$pfad" -Headers $h -ContentType $art -InFile $datei -TimeoutSec 300 | Out-Null
      $schritt = "Tabelle"
      # Name: steht im DokumentName etwas anderes als die Nr. (z. B. „Rapport 15.11.2023“), das; sonst die Dokumentart
      $titel = if ($f[7] -and $f[7].Trim() -ne $nr) { $f[7].Trim() } elseif ($f[2]) { $f[2] } else { "Zertifikat" }
      $gb = if ($f[8].Length -ge 10) { $f[8].Substring(0, 10) } else { $null }
      $zeilenJson = @{ pm_nr = $nr; doku = $doku; art = $f[2]; name = ($titel + $endung)
        url = "$U/storage/v1/object/public/zeichnungen/$pfad"; pfad = $pfad; gueltig_bis = $gb
        notiz = ("Gewatec " + $f[9] + $(if ($f[1] -eq "") { ", " + $f[10] + " / " + $f[7] } else { "" })); erstellt_von = "Gewatec"
        datum = $(if ($f[3]) { $f[3].Replace(" ", "T") } else { $null }) } | ConvertTo-Json -Compress
      try {
        Invoke-RestMethod -Method Post -Uri "$U/rest/v1/pruefmittel_zertifikate" -TimeoutSec 60 -ContentType "application/json; charset=utf-8" `
          -Headers @{ apikey = $KEY; Authorization = "Bearer " + $stand.token; Prefer = "return=minimal" } `
          -Body ([Text.Encoding]::UTF8.GetBytes($zeilenJson)) | Out-Null
      } catch {
        # 409 = steht schon drin (gleiche Dokument-Nr.), das ist gut
        if (-not ($_.Exception.Message -match "409")) { throw }
      }
      [void]$fertig.Add($doku); Add-Content -Path $pmZertStandDatei -Value $doku -Encoding ASCII
      $neu++
    } catch {
      Schreibe ("Prüfmittel-Zertifikat $doku nicht hochgeladen ($schritt): " + $_.Exception.Message + $(if ($_.ErrorDetails -and $_.ErrorDetails.Message) { " " + $_.ErrorDetails.Message } else { "" }))
      if ($_.Exception -is [UnauthorizedAccessException] -or $_.Exception -is [IO.IOException] -or $_.Exception.Message -match "Zugriff|verweigert|denied|being used") {
        [void]$fertig.Add($doku); $fehlt++; continue
      }
      break
    }
  }
  if ($neu -gt 0 -or $fehlt -gt 0) { Schreibe ("Prüfmittel-Zertifikate: $neu hochgeladen" + $(if ($fehlt) { ", $fehlt Dateien nicht gefunden" } else { "" })) }
}

# ---------- Reklamationen aus dem Gewatec (15. Dezember 2026) ----------
# Je Dokument: Datei nach zeichnungen/reklamationen/gewatec/<Nr>-<Doku>.<endung>, dann gewatec_reklamation
# (sql/reklamationen-gewatec.sql) legt die Reklamation abgeschlossen an und hängt die Datei an.
# Fehlt die Datei, kommt die Reklamation trotzdem. Stand in gewatec-rk-stand.txt.
$rkStandDatei = Join-Path $ordnerHier "gewatec-rk-stand.txt"
function ReklamationenHochladen([string]$liste) {
  if (-not (Test-Path $liste)) { return }
  $fertig = New-Object 'System.Collections.Generic.HashSet[string]'
  if (Test-Path $rkStandDatei) { foreach ($l in [IO.File]::ReadAllLines($rkStandDatei)) { if ($l) { [void]$fertig.Add($l) } } }
  $wurzelDa = Test-Path -LiteralPath $FA_WURZEL
  $start = Get-Date; $neu = 0; $fehlt = 0
  foreach ($zeile in [IO.File]::ReadAllLines($liste, [Text.Encoding]::UTF8)) {
    $f = $zeile.Split("`t"); if ($f.Count -lt 13) { continue }
    $doku = $f[0]; if (-not $doku -or $fertig.Contains($doku)) { continue }
    if (((Get-Date) - $start).TotalMinutes -ge 5) { break }
    $endung = $f[8].ToLower(); if (-not $endung) { $endung = ".pdf" }
    $datei = $null
    if ($wurzelDa) {
      foreach ($o in @($endung.TrimStart("."), "pdf", "jpg", "jpeg")) {
        $k = [IO.Path]::Combine($FA_WURZEL, $o, $f[7])
        if ($f[7] -and (Test-Path -LiteralPath $k)) { $datei = $k; break }
      }
    } else { continue }
    $schritt = "Datei"
    try {
      Anmelden
      $dj = $null
      if ($datei) {
        $art = if ($endung -eq ".pdf") { "application/pdf" } elseif ($endung -match "jpe?g") { "image/jpeg" } elseif ($endung -eq ".png") { "image/png" } else { "application/octet-stream" }
        $pfad = "reklamationen/gewatec/" + ($f[1] -replace '[^\w.-]', '') + "-$doku$endung"
        $schritt = "Ablage"
        Invoke-RestMethod -Method Post -Uri "$U/storage/v1/object/zeichnungen/$pfad" -Headers @{ apikey = $KEY; Authorization = "Bearer " + $stand.token; "x-upsert" = "true" } `
          -ContentType $art -InFile $datei -TimeoutSec 300 | Out-Null
        $name = if ($f[9] -and $f[9] -notmatch '^\d{12,}$') { $f[9] } elseif ($f[10]) { [IO.Path]::GetFileNameWithoutExtension($f[10]) } else { $f[12] }
        $dj = @{ name = ($name + $endung); url = "$U/storage/v1/object/public/zeichnungen/$pfad"; pfad = $pfad; gw_doku = $doku
          typ = $(if ($endung -eq ".pdf") { "pdf" } elseif ($endung -match "jpe?g|png|gif|bmp") { "bild" } else { "datei" }) }
      } else { $fehlt++ }
      $pers = $f[11]; $t = $pers.Split(","); if ($t.Count -eq 2) { $pers = ($t[1].Trim() + " " + $t[0].Trim()).Trim() }
      $p = @{ nr = $f[1]; art = $f[2]; hoco = $f[3]; teil = $f[4]; partner_nr = $f[5]; datum = $f[6]; bearbeiter = $pers }
      if ($dj) { $p.datei = $dj }
      $schritt = "Tabelle"
      Rpc "gewatec_reklamation" ('{"p":' + (ConvertTo-Json -InputObject $p -Compress -Depth 4) + '}') | Out-Null
      [void]$fertig.Add($doku); Add-Content -Path $rkStandDatei -Value $doku -Encoding ASCII
      if ($dj) { $neu++ }
    } catch {
      Schreibe ("Reklamation $($f[1]) Dokument $doku nicht übernommen ($schritt): " + $_.Exception.Message + $(if ($_.ErrorDetails -and $_.ErrorDetails.Message) { " " + $_.ErrorDetails.Message } else { "" }))
      if ($_.Exception -is [UnauthorizedAccessException] -or $_.Exception -is [IO.IOException] -or $_.Exception.Message -match "Zugriff|verweigert|denied|being used") {
        [void]$fertig.Add($doku); $fehlt++; continue
      }
      break
    }
  }
  if ($neu -gt 0 -or $fehlt -gt 0) { Schreibe ("Reklamationen: $neu Dokumente hochgeladen" + $(if ($fehlt) { ", $fehlt Dateien nicht gefunden" } else { "" })) }
}

$tmp = Join-Path $env:TEMP ("gewatec-takt-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Force -Path $tmp | Out-Null
$ps32 = Join-Path $env:windir "SysWOW64\WindowsPowerShell\v1.0\powershell.exe"
if (-not (Test-Path $ps32)) { $ps32 = "powershell.exe" }
$geaendert = 0
$ppsGut = $false
try {
  # Einmalige Textsuche (siehe SucheTexte), bis sie fertig ist
  $teile = @("PPS", "Kalkulation")
  # läuft, bis das fertige Ergebnis auf dem Server ist (.hochgeladen); ist schon alles
  # durchsucht, liest der Teil nur noch die Treffer-Datei, das geht schnell
  if (-not (Test-Path (Join-Path $ordnerHier "gewatec-suche2.hochgeladen")) -or -not (Test-Path (Join-Path $ordnerHier "gewatec-avg.hochgeladen"))) { $teile += "Suche" }
  if (-not (Test-Path (Join-Path $ordnerHier "gewatec-woop.hochgeladen"))) { $teile += "Woop" }
  if (-not (Test-Path (Join-Path $ordnerHier "gewatec-doku.hochgeladen"))) { $teile += "Doku" }
  if (-not (Test-Path (Join-Path $ordnerHier "gewatec-belief3.hochgeladen"))) { $teile += "BeLief" }
  if (-not (Test-Path (Join-Path $ordnerHier "gewatec-blvoll.hochgeladen"))) { $teile += "BlVoll" }
  if (-not (Test-Path (Join-Path $ordnerHier "gewatec-sammel.hochgeladen"))) { $teile += "Sammel" }
  foreach ($t in $teile) {
    $p = Start-Process -FilePath $ps32 -NoNewWindow -PassThru -WorkingDirectory $ordnerHier `
      -ArgumentList @("-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", ('"' + $MyInvocation.MyCommand.Path + '"'), "-Teil", $t, "-Ziel", ('"' + $tmp + '"'))
    $null = $p.Handle
    if (-not $p.WaitForExit($(if ($t -eq "Suche" -or $t -eq "Woop" -or $t -eq "BeLief") { 15 } else { 10 }) * 60000)) { try { $p.Kill() } catch { }; Schreibe "$t lesen nach 10 Minuten abgebrochen"
      # Der Dokumente-Überblick ist nur eine Nachschau: bricht er ab, nicht jeden Takt wieder 10 Minuten warten
      if ($t -eq "Doku") { Set-Content -Path (Join-Path $ordnerHier "gewatec-doku.hochgeladen") -Value "abgebrochen" -Encoding UTF8 }
      continue }
    if ($p.ExitCode -ne 0) { Schreibe "$t lesen fehlgeschlagen (siehe oben)" } elseif ($t -eq "PPS") { $ppsGut = $true }
    elseif ($t -eq "Suche") { Schreibe "Textsuche im Gewatec: Stand wird als suche_texte hochgeladen" }
  }
  # Kontrolle auswerten: fehlt etwas, nichts hochladen und keinen Abgleich (sonst würde mit
  # unvollständigen Daten gerechnet); Meldung ins HOFER-ERP (Gewatec-Knopf rot, Liste zeigt es)
  $abw = New-Object System.Collections.Generic.List[string]
  foreach ($k in @(Get-ChildItem -Path $tmp -Filter "kontrolle-*.txt")) {
    foreach ($l in [IO.File]::ReadAllLines($k.FullName, [Text.Encoding]::UTF8)) {
      $f = $l.Split("`t"); if ($f.Count -lt 3) { continue }
      if ([int64]$f[1] -ne [int64]$f[2]) { $abw.Add($f[0] + ": " + $f[1] + " statt " + $f[2]) }
    }
  }
  # Ergebnis der Textsuche gleich hochladen, auch wenn die Kontrolle unten den
  # Abgleich stoppt (am 30.11. ging es so verloren: 638 statt 639, weil sich im
  # Gewatec gerade etwas änderte)
  foreach ($sg in @(Get-ChildItem -Path $tmp -Filter "suche_*.json" | Sort-Object Name | Group-Object { $_.Name.Substring(0, $_.Name.Length - 9) })) {
    try {
      $neu = $true
      foreach ($f in $sg.Group) {
        $text = [IO.File]::ReadAllText($f.FullName, [Text.Encoding]::UTF8)
        Rpc "gewatec_hochladen" ('{"p_quelle":"' + $sg.Name + '","p_neu":' + $(if ($neu) { "true" } else { "false" }) + ',"p_zeilen":' + $text + '}') | Out-Null
        $neu = $false
      }
      $sg.Group | ForEach-Object { Remove-Item -Force $_.FullName }
      Schreibe ("Textsuche hochgeladen: " + $sg.Name + " (" + $sg.Count + " Stücke)")
      if ($sg.Name -eq "suche_texte" -and (Test-Path (Join-Path $ordnerHier "gewatec-suche2.fertig"))) { Set-Content -Path (Join-Path $ordnerHier "gewatec-suche2.hochgeladen") -Value (Get-Date -Format o) -Encoding UTF8 }
      if ($sg.Name -eq "suche_woop") { Set-Content -Path (Join-Path $ordnerHier "gewatec-woop.hochgeladen") -Value (Get-Date -Format o) -Encoding UTF8 }
      if ($sg.Name -eq "suche_doku") { Set-Content -Path (Join-Path $ordnerHier "gewatec-doku.hochgeladen") -Value (Get-Date -Format o) -Encoding UTF8 }
      if ($sg.Name -eq "suche_belief" -and (Test-Path (Join-Path $ordnerHier "gewatec-belief3.fertig"))) { Set-Content -Path (Join-Path $ordnerHier "gewatec-belief3.hochgeladen") -Value (Get-Date -Format o) -Encoding UTF8 }
      if ($sg.Name -eq "suche_blvoll") { Set-Content -Path (Join-Path $ordnerHier "gewatec-blvoll.hochgeladen") -Value (Get-Date -Format o) -Encoding UTF8 }
      if ($sg.Name -eq "suche_sammel") { Set-Content -Path (Join-Path $ordnerHier "gewatec-sammel.hochgeladen") -Value (Get-Date -Format o) -Encoding UTF8 }
      if ($sg.Name -eq "suche_avg") { Set-Content -Path (Join-Path $ordnerHier "gewatec-avg.hochgeladen") -Value (Get-Date -Format o) -Encoding UTF8 }
    } catch { Schreibe ("Textsuche nicht hochgeladen (" + $sg.Name + "): " + $_.Exception.Message) }
  }
  if ($abw.Count -gt 0) {
    $text = "Kontrolle: Daten aus Gewatec unvollständig, kein Abgleich. " + ($abw -join "; ")
    Schreibe $text
    try { Rpc "gewatec_fehler" ('{"p_text":' + (ConvertTo-Json $text) + '}') | Out-Null } catch { }
    # beim nächsten Mal alles neu hochladen und abgleichen, damit der Fehler wieder verschwindet
    $stand.summen = @{}; StandSichern
    exit 1
  }
  $gruppen = Get-ChildItem -Path $tmp -Filter "*.json" | Sort-Object Name | Group-Object { $_.Name.Substring(0, $_.Name.Length - 9) }
  foreach ($g in $gruppen) {
    $q = $g.Name
    $texte = @($g.Group | ForEach-Object { [IO.File]::ReadAllText($_.FullName, [Text.Encoding]::UTF8) })
    $summe = Pruefsumme ($texte -join "`n")
    if ($stand.summen[$q] -eq $summe) { continue }
    $neu = $true
    foreach ($text in $texte) {
      $body = '{"p_quelle":"' + $q + '","p_neu":' + $(if ($neu) { "true" } else { "false" }) + ',"p_zeilen":' + $text + '}'
      Rpc "gewatec_hochladen" $body | Out-Null
      $neu = $false
    }
    $stand.summen[$q] = $summe; StandSichern
    Schreibe ("$q hochgeladen (" + $texte.Count + " Stücke)")
    $geaendert++
  }
  # Ohne frische Gewatec-Daten kein Abgleich (sonst würde mit altem Stand gerechnet)
  if (-not $ppsGut) { Schreibe "Kein Abgleich, weil das Lesen im Gewatec nicht klappte"; exit 1 }
  if ($geaendert -eq 0 -and -not $Jetzt) {
    # nichts Neues im Gewatec: nur melden, dass geprüft wurde (kleiner Eintrag, damit der Punkt im HOFER-ERP grün bleibt)
    try { Rpc "gewatec_geprueft" "{}" | Out-Null } catch { }
  }
  $alt = $true
  if ($stand.abgleich) { try { $alt = ((Get-Date) - [datetime]::Parse($stand.abgleich, $kultur)).TotalHours -ge 6 } catch { } }
  if ($geaendert -gt 0 -or $alt -or $Jetzt) {
    try {
      $erg = Rpc "gewatec_abgleich" "{}"
      $stand.abgleich = (Get-Date).ToString("o", $kultur); StandSichern
      # Unterpositionen an die Auftragspositionen hängen (sql/erp-unterpositionen.sql); fehlt die
      # Funktion noch, läuft alles andere weiter
      try { $up = Rpc "gewatec_unterpos" "{}"; Schreibe ("Unterpositionen: " + ($up | ConvertTo-Json -Compress)) } catch { Schreibe ("Unterpositionen nicht abgeglichen: " + $_.Exception.Message) }
      # Fertigmeldungen aus dem Gewatec an die Fertigungsaufträge (sql/gewatec-fa-buchungen.sql)
      try { $fb = Rpc "gewatec_fa_buchungen" "{}"; Schreibe ("FA-Buchungen: " + ($fb | ConvertTo-Json -Compress)) } catch { Schreibe ("FA-Buchungen nicht abgeglichen: " + $_.Exception.Message) }
      Schreibe ("Abgleich: " + ($erg.zahlen | ConvertTo-Json -Compress) + $(if ($erg.hinweise) { " " + ($erg.hinweise -join "; ") } else { "" }))
    } catch {
      $f = $_.Exception.Message
      try { if ($_.ErrorDetails.Message) { $f = $_.ErrorDetails.Message } } catch { }
      Schreibe ("Abgleich fehlgeschlagen: " + $f)
      try { Rpc "gewatec_fehler" ('{"p_text":' + (ConvertTo-Json $f) + '}') | Out-Null } catch { }
      # beim nächsten Mal alles neu hochladen
      $stand.summen = @{}; StandSichern
      exit 1
    }
  }
  ZertifikateHochladen (Join-Path $tmp "zertifikate.txt") (Join-Path $tmp "zert-module.txt")
  $pmListe = Join-Path $tmp "pm-zertifikate.txt"
  Schreibe ("Prüfmittel-Zertifikate im Gewatec: " + $(if (Test-Path $pmListe) { @([IO.File]::ReadAllLines($pmListe)).Count } else { "keine Liste" }))
  PmZertifikateHochladen $pmListe
  ReklamationenHochladen (Join-Path $tmp "reklamationen.txt")
  FasHochladen (Join-Path $tmp "fas.txt")
} finally {
  # Die letzten Zeilen des Protokolls in die Datenbank (gewatec_roh, Quelle takt_protokoll), damit man
  # aus der Ferne sieht, was der Takt tut (10.12.2026: Prüfmittel-Zertifikate kamen nicht an, Protokoll nur am PC)
  try {
    $letzte = @(Get-Content -Path $protDatei -Encoding UTF8 -Tail 40 | ForEach-Object { @{ z = [string]$_ } })
    Rpc "gewatec_hochladen" ('{"p_quelle":"takt_protokoll","p_neu":true,"p_zeilen":' + (ConvertTo-Json -InputObject $letzte -Compress) + '}') | Out-Null
  } catch { }
  try { Remove-Item -Recurse -Force $tmp } catch { }
}
exit 0
