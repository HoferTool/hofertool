# Gewatec-Abgleich: holt ALLES, was das HoferTool aus dem Gewatec braucht, in einem Durchgang.
# NUR LESEN: alles laeuft in einer Transaktion, die am Schluss immer zurueckgenommen wird.
# Nimmt die ODBC-Verbindungen "PPS" (Gewatec) und "Kalkulation" (WinKalk), die auf diesem PC eingerichtet sind.
# Start (Windows-Taste + R): siehe ENTSCHEIDUNGEN.md, Stichwort Gewatec-Abgleich.
# Ergebnis: Gewatec-Abgleich.zip im Benutzerordner (z. B. C:\Users\Patrick\Gewatec-Abgleich.zip).
$ErrorActionPreference = "Continue"
# Alles mitschreiben, damit man Fehler auch sieht, wenn das Fenster zugeht
try { Start-Transcript -Path "$env:USERPROFILE\WinKalk-Abgleich-Protokoll.txt" -Force | Out-Null } catch {}
$wurzel = "$env:USERPROFILE\Gewatec-Abgleich"
$kultur = [System.Globalization.CultureInfo]::InvariantCulture

# 1) Gewatec (PPS): Stammdaten, Belege, Lager, Fertigung, Angebote, Maschinen
$pps = @(
 "vArtikel","vKundenstamm","vKundenLieferanschrift","vKundenRechnungsanschrift","vLieferantenstamm","vLagerort",
 "vArbeitsplan","vArbeitsplanPos","vArbeitsgang","vArbeitsgangInternDetails","vArbeitsgangExternDetails",
 "vLagerbewegung","vLagerbestand","vChargenverfolgung1",
 "vAuftrag","vAuftragsPosition","vAuftragsUnterPosition","vFaelligkeitsposition",
 "vLieferscheinKopf","vLieferscheinPosition",
 "vRechnungskopf","vRechnungsposition","vRechnungZahlungsDatum",
 "vBestellung","vBestellPosition","vBestellLieferFaelligkeit","vReEingangBe",
 "vFAJournalPos","vFAJournalPos2","vCRWFAVerbrauch_Details","vExternDokuBetriebsauftrag","vExternDokuBetriebsauftragPos",
 "vAngebot","vAngebotZusatz","vAngebotsPosition","vTextAngebotsPos","vStatAngebotPosStaffel","vNachkalkExtAFO",
 "vKLKMaschine","vKLKArbeitsplatz","vMaschine","vArbeitsplatz","vArbeitsplatzgruppe","vKostenstelle","vCRWMSSDefaultSchicht"
)
# Neu gesucht (fehlten beim ersten Mal): Werkstoffgruppe, Artikeltexte, Disposition, Einkauf, Dimension
$muster = 'Werkstoff|ArtikelText|Artikeltext|TextArtikel|Dispo|Einkauf|Dimension|Abmessung|Farbe'

# 2) WinKalk (Kalkulation)
$kalk = @(
 "tblKLKKopf","tblKLKAVG","tblKlkArbeitsplan","tblKlkArbeitsplanKopf","tblKLKStaffel",
 "tblKLKStaffelZusatz","tblKLKStaffelpreise","tblKLKArtikelbeschreibung","tblKLKMaterialbeschreibung","tblKLKTexte",
 "tblKLKUMARBEITUNG","tblKLKEGB","tblKLKVGB","tblKLKKommentar","tblKLKStueckliste",
 "tblKLKVerfolgung","tblMSS","tblWerkzeuge","tblKLKStatus","tblKLKStatusGrund",
 "tblmaterialgewicht","tblAbmessung","tblTEXTLIEFERBEDINGUNG","tblTEXTVERSAND","tblTEXTZAHLUNGSBEDINGUNG","tblKLKStartwerte"
)

function Hole($verb, $tr, $voll, $datei) {
  $sw = New-Object System.IO.StreamWriter($datei, $false, (New-Object System.Text.UTF8Encoding($true)))
  $n = 0
  try {
    $bef = $verb.CreateCommand(); $bef.Transaction = $tr; $bef.CommandTimeout = 900
    $bef.CommandText = "SELECT * FROM $voll"
    $rd = $bef.ExecuteReader()
    $sw.WriteLine(((0..($rd.FieldCount - 1)) | ForEach-Object { $rd.GetName($_) }) -join ";")
    while ($rd.Read()) {
      $teile = New-Object string[] $rd.FieldCount
      for ($i = 0; $i -lt $rd.FieldCount; $i++) {
        if ($rd.IsDBNull($i)) { $teile[$i] = ""; continue }
        $w = $rd.GetValue($i)
        if ($w -is [datetime]) { $s = $w.ToString("yyyy-MM-dd HH:mm:ss") }
        elseif ($w -is [byte[]]) { $s = "" }
        elseif ($w -is [System.IFormattable]) { $s = $w.ToString($null, $kultur) }
        else { $s = [string]$w }
        if ($s -match '[;"\r\n]') { $s = '"' + ($s -replace '"', '""') + '"' }
        $teile[$i] = $s
      }
      $sw.WriteLine($teile -join ";"); $n++
    }
    $rd.Close(); Write-Host "$n Zeilen"
  } catch { Write-Host ("FEHLER: " + $_.Exception.Message) }
  finally { $sw.Close() }
}

function Durchgang($dsn, $liste, $ordner, $suche) {
  New-Item -ItemType Directory -Force -Path $ordner | Out-Null
  $verb = New-Object System.Data.Odbc.OdbcConnection("DSN=$dsn")
  try { $verb.Open() } catch { Write-Host "Verbindung $dsn geht nicht: $($_.Exception.Message)"; return }
  $tr = $verb.BeginTransaction()
  try {
    $namen = @($liste)
    if ($suche) {
      $alle = @()
      try { $alle += $verb.GetSchema("Views").Rows } catch {}
      foreach ($r in $alle) { if ($r.TABLE_SCHEM -eq "DBA" -and $r.TABLE_NAME -match $suche -and $namen -notcontains $r.TABLE_NAME) { $namen += $r.TABLE_NAME } }
    }
    foreach ($name in $namen) {
      Write-Host -NoNewline "$dsn $name ... "
      Hole $verb $tr ('"DBA"."' + $name + '"') "$ordner\$name.csv"
    }
  } finally { $tr.Rollback(); $verb.Close() }
}

# Nur WinKalk, in einem eigenen Fenster: zusammen mit dem Gewatec im gleichen Fenster stuerzte der 32-Bit-Treiber ab
if (Test-Path "$wurzel\winkalk") { Remove-Item -Recurse -Force "$wurzel\winkalk" }
Durchgang "Kalkulation" $kalk "$wurzel\winkalk" $null
(Get-Date).ToString("yyyy-MM-dd HH:mm") | Out-File "$wurzel\winkalk\stand.txt"
$zip = "$env:USERPROFILE\WinKalk-Abgleich.zip"
if (Test-Path $zip) { Remove-Item $zip }
Add-Type -AssemblyName System.IO.Compression.FileSystem
[System.IO.Compression.ZipFile]::CreateFromDirectory("$wurzel\winkalk", $zip)
"Fertig: $zip"
try { Stop-Transcript | Out-Null } catch {}

