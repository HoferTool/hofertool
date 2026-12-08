// =================================================================
//  WINKALK-KALKULATION GENAU NACHBAUEN (seit 1.1124.0)
//
//  Patrick 8. Dezember 2026: „es dürfen keine Differenzen in den
//  Kalkulationen mehr bestehen“. WinKalk rechnet jede Kalkulation mit den
//  Stundensätzen von damals und kennt Kosten, die die erste Übernahme nicht
//  mitnahm (Werkzeugkosten pauschal, FGK pauschal, Werkzeugverschleiss,
//  Rüsten nicht verrechnet, Postensatz, Nebenkosten der Fremdfertigung,
//  Fertiggewicht, Stücklisten). Hier werden die Arbeitsgänge einer aus
//  WinKalk übernommenen Kalkulation aus `kalkulationen.winkalk` neu gebaut:
//    - je Arbeitsgang und Staffel die Werte und die festen Sätze aus WinKalk
//      (satzFix, satzVar, satzRuest; leer hiesse: Satz der Maschine),
//    - das Rüsten einer Maschine in „Maschine einrichten“ davor (Umbau seit
//      1.986), ein leeres Einrichten wird genommen, nichts wird gelöscht,
//    - Material je Staffel genau (Preis, Material-GK pauschal),
//    - was danach noch fehlt (Stücklisten, die WinKalk nicht mitgibt, und
//      Rundungen von WinKalk), als eigener Arbeitsgang „Ausgleich WinKalk“:
//      variabel über den Werkzeugverschleiss, fix über das Rüsten.
//  Das Ergebnis: Herstell- und Grenzkosten jeder Staffel wie in WinKalk.
//  Nicht angefasst werden Kalkulationen, die jemand im HOFER-ERP gespeichert hat.
// =================================================================
import { staffelRechnen, materialRechnen, istMaschine, ruestStelleFuer, istEinrichten, ruestenUmbauen, einrichtenAbgleichen } from "./kalkulation.js";

export const WINKALK_STAND = 1124;
const n = (x) => Number(x) || 0;
const t = (x, st = 6) => String(Math.round(n(x) * 10 ** st) / 10 ** st);
const p = (x) => { const v = t(x); return v === "0" ? "" : v; };
const JE = { "0": "kg", "3": "100stk", "4": "1000stk" };
// Rüstzeit-Einheit: 2 = Stunden, 1 = Minuten, 0 = Sekunden; -1 rechnet WinKalk nicht
const RF = { "2": 1, "1": 1 / 60, "0": 1 / 3600, "-1": 0 };
const AUSGLEICH = "wkausgleich";

function istExtern(a) {
  if (String(a.Maschine1 || "").trim()) return false;
  const fremd = Object.keys(a).some((x) => x.startsWith("Fertigungseinzelkosten_Extern") && n(a[x]) !== 0);
  return fremd || n(a.Kostensatz1) > 0 || n(a.Postensatz) > 0 || String(a.Status || "") === "1";
}

// Noch so, wie WinKalk sie gab: nie im HOFER-ERP gespeichert, oder zuletzt vom Abgleich
// (geändert = Speicherzeit in WinKalk)
export function vonWinkalk(e) {
  if (!e || !e.winkalk) return false;
  if (!e.geaendert_von) return true;
  const wk = String(((e.winkalk || {}).kopf || {}).SaveDateTime || "").slice(0, 19);
  return !!wk && String(e.geaendert_am || "").slice(0, 19).replace("T", " ") === wk;
}

// Baut daten neu; gibt eine Kopie zurück. maschinen = kalk_maschinen.
export function winkalkBauen(daten, winkalk, maschinen) {
  const k = structuredClone(daten);
  const w = winkalk || {}, kopf = w.kopf || {}, se = n(kopf.Stueckzahleinheit) || 1;
  let st = k.staffeln || [];
  const nst = Math.min(st.length, 5);
  const alt = Object.fromEntries((k.ags || []).map((a) => [a.key, a]));
  st.forEach((s) => { s.ag = {}; });
  const ags = [];
  const fg = n(kopf.Fertiggewicht) / se;
  for (const a of w.avg || []) {
    if (n(a.Deaktiviert)) continue;
    const key = "w" + a.Nummer, o = alt[key] || {};
    const bez = o.bez || a.Beschreibung || a.Arbeitsvorgang || "";
    if (istExtern(a)) {
      // WinKalk rechnet je kg mit dem Fertiggewicht (ohne Fertiggewicht 0 kg)
      const ag = { key, art: "extern", bez, lieferant: o.lieferant || a.Lieferant || "",
        je: JE[String(a.KostensatzEinheit || "0")] || "stk", extern: p(a.Kostensatz1), posten: p(a.Postensatz), postenBis: p(a.PostensatzBis),
        kgStk: t(fg), ruestPausch: p(a.RuestkostenPauschal), ruestVerr: !!n(a.RuestkostenVerrechnen1), werkzVerr: true,
        transpPausch: p(a.TransportkostenPauschal), transpStk: p(a.Transportkosten), verpPausch: p(a.VerpackungskostenPauschal), protPausch: p(a.OberflaechePauschal) };
      for (const f of ["lieferant_id", "lieferant_nr"]) if (o[f] != null) ag[f] = o[f];
      st.forEach((s, i) => { if (i < nst) { const I = i + 1;
        s.ag[key] = { extern: t(a["Kostensatz" + I]), werkzPausch: n(a["WerkzeugkostenVerrechnen" + I]) ? t(a["WerkzeugkostenPauschal" + I]) : "0" }; } });
      ags.push(ag); continue;
    }
    const werte = [1, 2, 3, 4, 5].slice(0, Math.max(nst, 1)).map((I) => {
      const f = { "1": 60, "2": 3600 }[String(a["Stueckzeiteinheit" + I] || "0")] || 1;
      const rf = RF[String(a["RuestzeitEinheit" + I] || "0")] ?? 0;
      return { te: t(n(a["Stueckzeit" + I]) * f / (n(a["StueckzeitPro" + I]) || 1), 4),
        erst: t(n(a["Ruestzeit" + I]) * rf, 6), folge: t(n(a["RuestzeitFolgeruesten" + I]) * rf, 6), fgk: t(a["FertigungsGKProz" + I]),
        werkz: n(a["WerkzeugkostenVerschleissVerrechnen" + I]) ? t(n(a["WerkzeugkostenVerschleiss" + I]) / se) : "0",
        werkzPausch: n(a["WerkzeugkostenVerrechnen" + I]) ? t(a["WerkzeugkostenPauschal" + I]) : "0", fgkPausch: t(a["FertigungsGKPausch" + I]),
        satzFix: t(a["MaschinenStundenSatz_fix" + I]), satzVar: t(a["MaschinenStundenSatz_var" + I]),
        satzRuest: n(a["RuestkostenVerrechnen" + I]) ? t(a["RuestStundenSatz_fix" + I]) : "0" };
    });
    // „Maschine einrichten“ aus WinKalk ohne Kosten ist nur ein Platzhalter: ohne Rüstzeit,
    // damit das Rüsten der Maschine dorthin kommt (Patrick 30. November 2026)
    if (istEinrichten({ bez }) && !String(a.Maschine1 || "").trim()) werte.forEach((v) => { if (!n(v.satzRuest)) { v.erst = "0"; v.folge = "0"; } });
    const multi = werte.some((v) => JSON.stringify(v) !== JSON.stringify(werte[0]));
    const ag = { key, art: "intern", bez, masch: o.masch || "", multi, laufTag: o.laufTag || "", ...werte[0] };
    if (multi) st.forEach((s, i) => { if (i < werte.length) s.ag[key] = { ...werte[i] }; });
    ags.push(ag);
  }
  // Rüsten einer Maschine in „Maschine einrichten“ davor
  const neu = [];
  const hatR = (x) => n(x.erst) > 0 || n(x.folge) > 0;
  const belegt = new Set();
  for (const a of ags) {
    const m = a.art === "extern" ? null : (maschinen || []).find((x) => x.id === a.masch);
    const stR = a.multi && st.some((s) => s.ag[a.key] && hatR(s.ag[a.key]));
    const ziel = m && istMaschine(m) ? ruestStelleFuer(m, maschinen) : null;
    if (!ziel || istEinrichten(a) || !(hatR(a) || stR)) { neu.push(a); continue; }
    let e = [...neu].reverse().find((x) => istEinrichten(x) && !belegt.has(x.key) && !hatR(x) && !st.some((s) => s.ag[x.key] && hatR(s.ag[x.key])));
    if (!e) {
      e = { bez: "Maschine einrichten", art: "intern", key: "agr" + a.key, te: "0", werkz: "0", werkzPausch: "0", fgkPausch: "0", satzFix: "0", satzVar: "0", laufTag: "" };
      neu.push(e);
    }
    belegt.add(e.key);
    // Ein vorhandenes Einrichten behält seine eigenen Kosten (z. B. FGK pauschal), es nimmt nur das Rüsten
    const eigenMulti = !!e.multi;
    Object.assign(e, { masch: ziel.id, erst: a.erst, folge: a.folge, fgk: a.fgk, satzRuest: a.satzRuest, multi: !!a.multi || eigenMulti });
    if (e.multi) st.forEach((s, i) => { if (i >= nst) return; const q = s.ag[a.key] || a;
      const basis = s.ag[e.key] || { te: e.te, werkz: e.werkz, werkzPausch: e.werkzPausch, fgkPausch: e.fgkPausch, satzFix: e.satzFix, satzVar: e.satzVar };
      s.ag[e.key] = { ...basis, erst: q.erst, folge: q.folge, fgk: q.fgk, satzRuest: q.satzRuest }; });
    a.erst = "0"; a.folge = "0";
    if (a.multi) st.forEach((s) => { const q = s.ag[a.key]; if (q) { q.erst = "0"; q.folge = "0"; } });
    neu.push(a);
  }
  k.ags = neu;
  // Material je Staffel genau wie WinKalk (Einzelkosten über den Preis, der Rest als GK pauschal)
  st.forEach((s, i) => {
    const ws = (w.staffeln || [])[i];
    if (!ws || !(n(s.menge) > 0)) return;
    const eigen = Object.fromEntries(Object.entries(s.mat || {}).filter(([, v]) => String(v ?? "").trim()));
    const mat = materialRechnen({ ...(k.material || {}), ...eigen }, n(s.menge));
    // WinKalk speichert die Materialkosten meist je Stückzahleinheit, bei manchen Kalkulationen
    // aber je Stück (z. B. Einsatz in kg je 100 Stk). Die Einheit nehmen, die zum Material passt.
    const basis = (n(mat.roh) - n(mat.gutschrift)) / n(s.menge);
    const f = se !== 1 && basis > 0 && Math.abs(n(ws.MaterialEinzelkosten) - basis) < Math.abs(n(ws.MaterialEinzelkosten) / se - basis) ? 1 : se;
    const soll = n(ws.MaterialGesamtkosten1) / f, einzel = n(ws.MaterialEinzelkosten) / f;
    if (Math.abs(mat.jeStk - soll) < 0.00005) return;
    const kgStk = mat.kg / n(s.menge);
    s.mat = { ...(s.mat || {}) };
    if (kgStk > 0) s.mat.preis = t(einzel / kgStk, 8);
    s.mat.gk = "0";
    s.mat.gkPausch = t((soll - (kgStk > 0 ? einzel : 0)) * n(s.menge), 6);
  });
  // Wie beim Öffnen: Umbau und Kostenstelle des Einrichtens, damit der Ausgleich danach stimmt
  const fertig = einrichtenAbgleichen(ruestenUmbauen(k, maschinen).k, maschinen);
  k.ags = fertig.ags; k.staffeln = fertig.staffeln; st = k.staffeln;
  // Ausgleich: was WinKalk sonst noch rechnete (Stücklisten, Rundungen)
  const rest = st.map((s, i) => {
    const ws = (w.staffeln || [])[i];
    if (!ws || !(n(s.menge) > 0)) return null;
    const r = staffelRechnen(k, s, maschinen);
    const hk = n(ws.Herstellungskosten) / se - r.herstell, gk = n(ws.Grenzkosten) / se - r.grenz;
    return { hk, gk, menge: n(s.menge), istHk: r.herstell, sollHk: n(ws.Herstellungskosten) / se, istGk: r.grenz, sollGk: n(ws.Grenzkosten) / se };
  });
  // Nur wenn man es sieht: auf 4 Stellen gerundet anders als WinKalk (WinKalk speichert 4 Stellen)
  const r4 = (x) => Math.round(x * se * 10000);
  if (rest.some((x) => x && (r4(x.istHk) !== r4(x.sollHk) || r4(x.istGk) !== r4(x.sollGk)))) {
    const ag = { key: AUSGLEICH, art: "intern", bez: "Ausgleich WinKalk (Stückliste, Rundung)", masch: "", multi: true, laufTag: "",
      te: "0", erst: "0", folge: "0", fgk: "0", werkz: "0", werkzPausch: "0", fgkPausch: "0", satzFix: "0", satzVar: "0", satzRuest: "0" };
    rest.forEach((x, i) => {
      if (!x) return;
      // variabler Teil über den Werkzeugverschleiss je Stück, fixer über 1 Std Rüsten
      st[i].ag[AUSGLEICH] = { werkz: t(x.gk, 8), erst: "1", satzRuest: t((x.hk - x.gk) * x.menge, 6) };
    });
    k.ags.push(ag);
  }
  k.winkalkStand = WINKALK_STAND;
  return k;
}
