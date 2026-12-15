# Fibu-Export (TAF): Strasse aus Name 2 nehmen, wenn das Strassenfeld leer ist
# (Gewatec-Kunden wie FAULHABER „Lengnaustrasse 13“, seit 1.1258.1).
import os, subprocess
HIER = os.path.dirname(os.path.abspath(__file__))
JS = r"""
import { strasseVon, fibuTaf } from './src/daten/fibuTaf.js';
const f = [
  [{ strasse: '', name2: 'Lengnaustrasse 13' }, 'Lengnaustrasse 13'],
  [{ strasse: '', name2: 'KUNSTSTOFF-TECHNIK' }, ''],
  [{ strasse: '', name2: 'Metallwarenfabrik' }, ''],
  [{ strasse: 'Mässmattweg 2', name2: 'Lengnaustrasse 13' }, 'Mässmattweg 2'],
  [{ strasse: '', name2: 'EORI Nr. DE2023245' }, ''],
  [{ strasse: '', name2: 'Postfach 12' }, ''],
  [{ strasse: '', name3: 'Rybnicka 129' }, 'Rybnicka 129'],
  [{}, ''],
];
for (const [a, e] of f) { const r = strasseVon(a); if (r !== e) console.log('FEHLER', JSON.stringify(a), '->', r); }
const d = { bedingungen: [], partnerMap: new Map([['p1', { nr: '10825', name: 'FAULHABER Minimotor Grenchen',
  daten: { adresse: { strasse: '', name2: 'Lengnaustrasse 13', plz: '2540', ort: 'Grenchen', land: 'CH' } } }]]) };
const t = fibuTaf(d, [{ nr: '2026009637', partner_id: 'p1', datum: '2026-12-15', typ: 'rechnung', daten: {} }], () => ({ netto: 5200, steuer: 421.2 }));
if (!t.includes('Road="Lengnaustrasse 13"')) console.log('FEHLER Road fehlt:', t.split('\n').find((z) => z.startsWith('{Adr')));
console.log('fertig');
"""
r = subprocess.run(["node", "--input-type=module", "-e", JS], cwd=os.path.join(HIER, ".."), capture_output=True, text=True)
aus = r.stdout + r.stderr
fehler = [z for z in aus.splitlines() if "FEHLER" in z or "Error" in z]
if "fertig" not in aus: fehler.append(aus[-500:])
for z in fehler: print(z)
print("Fehler:", "keine" if not fehler else len(fehler))
