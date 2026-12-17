// =================================================================
//  Datumstasten im ganzen HoferTool (seit 1.603.0, Wunsch Patrick
//  17. November 2026: „wenn ein Datum steht, soll mit w eine Woche nach
//  vorne gesprungen werden, mit m einen Monat, mit j ein Jahr, mit der
//  Minustaste einen Tag zurück … mit t jeweils einen Tag nach vorne“).
//  Gilt in jedem Datumsfeld (input type="date") und in jedem Textfeld,
//  in dem genau ein Datum steht (17.11.26, 17.11.2026, 2026-11-17).
//  H setzt heute, wie schon im Kopf von HOFERCAM. Die Schreibweise des
//  Felds bleibt, wie sie war. Ein Feld mit anderem Text tippt normal.
//  Seit 1.1234.0 (Wunsch Patrick 14. Dezember 2026): Plus einen Tag vor,
//  Minus einen Tag zurück, auch auf dem Ziffernblock; im leeren
//  Datumsfeld zählen Plus und Minus ab heute.
// =================================================================

const SCHRITT = { t: [0, 0, 1], w: [0, 0, 7], m: [0, 1, 0], j: [1, 0, 0], "-": [0, 0, -1], "+": [0, 0, 1] };

// Ziffernblock und ältere Browser melden die Tasten teils anders
function tasteName(e) {
  if (e.key === "Subtract" || e.code === "NumpadSubtract") return "-";
  if (e.key === "Add" || e.code === "NumpadAdd") return "+";
  return String(e.key || "").toLowerCase();
}

const zwei = (n) => String(n).padStart(2, "0");

// Text → { datum, art } oder null
export function datumLesen(text) {
  const s = String(text || "").trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (m) return gueltig(+m[1], +m[2], +m[3], { iso: true });
  m = /^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})$/.exec(s);
  if (m) {
    const kurz = m[3].length === 2;
    const j = kurz ? 2000 + +m[3] : +m[3];
    return gueltig(j, +m[2], +m[1], { kurz, ohneNull: m[1].length === 1 && m[2].length === 1 });
  }
  return null;
}

function gueltig(j, mo, t, art) {
  const d = new Date(j, mo - 1, t);
  if (d.getFullYear() !== j || d.getMonth() !== mo - 1 || d.getDate() !== t) return null;
  return { datum: d, art };
}

export function datumSchreiben(d, art) {
  if (art.iso) return d.getFullYear() + "-" + zwei(d.getMonth() + 1) + "-" + zwei(d.getDate());
  const t = art.ohneNull ? String(d.getDate()) : zwei(d.getDate());
  const mo = art.ohneNull ? String(d.getMonth() + 1) : zwei(d.getMonth() + 1);
  const j = art.kurz ? zwei(d.getFullYear() % 100) : String(d.getFullYear());
  return t + "." + mo + "." + j;
}

// Monate und Jahre: 31. Januar + 1 Monat = 28./29. Februar, nicht 3. März
export function datumSchieben(d, [dj, dm, dt]) {
  if (dt) return new Date(d.getFullYear(), d.getMonth(), d.getDate() + dt);
  const ziel = new Date(d.getFullYear() + dj, d.getMonth() + dm, 1);
  const letzter = new Date(ziel.getFullYear(), ziel.getMonth() + 1, 0).getDate();
  ziel.setDate(Math.min(d.getDate(), letzter));
  return ziel;
}

// Wert setzen, so dass React es als Eingabe merkt
function wertSetzen(feld, wert) {
  const proto = Object.getPrototypeOf(feld);
  const setzer = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  if (setzer) setzer.call(feld, wert); else feld.value = wert;
  feld.dispatchEvent(new Event("input", { bubbles: true }));
  feld.dispatchEvent(new Event("change", { bubbles: true }));
}

// Wert unverändert, aber die App soll ihn (nochmals) bekommen
// (React hat den zurückgehaltenen Wert nie gesehen und merkt den Wechsel)
let durchlassen = false;
function wertMelden(feld) {
  durchlassen = true;
  try { ["input", "change"].forEach((art) => feld.dispatchEvent(new Event(art, { bubbles: true }))); }
  finally { durchlassen = false; }
}

function tasteVerarbeiten(e) {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
  const taste = tasteName(e);
  if (!SCHRITT[taste] && taste !== "h") return;
  const feld = e.target;
  if (!feld || feld.tagName !== "INPUT" || feld.readOnly || feld.disabled) return;
  const typ = (feld.type || "text").toLowerCase();
  if (typ !== "date" && typ !== "text" && typ !== "search") return;
  if (feld.hasAttribute("data-ohne-datumtasten")) return;

  let gelesen = typ === "date"
    ? (feld.value ? datumLesen(feld.value) : null)
    : datumLesen(feld.value);
  // Leeres Datumsfeld: H setzt heute, Plus und Minus zählen ab heute
  if (!gelesen) {
    if (typ === "date" && (taste === "h" || taste === "+" || taste === "-")) {
      const h = new Date();
      gelesen = { datum: new Date(h.getFullYear(), h.getMonth(), h.getDate()), art: { iso: true } };
    } else return;
  }
  // In einem Textfeld mit Markierung eines Teils tippt man wohl gerade neu
  if (typ !== "date" && feld.selectionStart != null && feld.selectionEnd - feld.selectionStart > 0
    && feld.selectionEnd - feld.selectionStart < feld.value.length) return;

  e.preventDefault();
  const heute = new Date();
  const neu = taste === "h" ? new Date(heute.getFullYear(), heute.getMonth(), heute.getDate()) : datumSchieben(gelesen.datum, SCHRITT[taste]);
  wertSetzen(feld, datumSchreiben(neu, typ === "date" ? { iso: true } : gelesen.art));
  if (typ !== "date") try { feld.setSelectionRange(feld.value.length, feld.value.length); } catch { /* egal */ }
}

// =================================================================
//  Kurzeingabe TTMMJJ (seit 1.1284.0, Wunsch Patrick 17. Dezember 2026:
//  „150427 für 15.04.2027“). Im Datumsfeld des Browsers landen die
//  Ziffern 15, 04, 27 als Jahr 0027. Ein Jahr unter 100 meint immer
//  20xx; korrigiert wird erst beim Verlassen des Felds oder mit Enter,
//  weil „2027“ unterwegs auch als 0002, 0020, 0202 durchläuft.
//  TTMMJJJJ (15042027) kann der Browser schon selbst. In Textfeldern
//  mit Platzhalter „TT.MM.JJ“ wird 150427 zu 15.04.27 (JJJJ bleibt JJJJ).
// =================================================================

export function kurzJahrKorrigieren(wert) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(wert || ""));
  if (!m || +m[1] >= 100) return null;
  return gueltig(2000 + +m[1], +m[2], +m[3], { iso: true }) ? (2000 + +m[1]) + "-" + m[2] + "-" + m[3] : null;
}

// 150427 / 15042027 in einem Text-Datumsfeld → 15.04.27 / 15.04.2027
export function ziffernDatum(text) {
  const m = /^(\d{2})(\d{2})(\d{2}|\d{4})$/.exec(String(text || "").trim());
  if (!m) return null;
  const j = m[3].length === 2 ? 2000 + +m[3] : +m[3];
  return gueltig(j, +m[2], +m[1], {}) ? m[1] + "." + m[2] + "." + m[3] : null;
}

function istTextDatumsfeld(feld) {
  const typ = (feld.type || "text").toLowerCase();
  return (typ === "text" || typ === "search") && (feld.hasAttribute("data-datum") || /^TT\.MM\./i.test(feld.placeholder || ""));
}

// Halb getipptes Jahr (0002, 0027, 0202) im Datumsfeld des Browsers
function halbesJahr(feld) {
  if (!feld || feld.tagName !== "INPUT" || (feld.type || "").toLowerCase() !== "date") return false;
  const m = /^(\d{4,})-/.exec(feld.value || "");
  return !!m && +m[1] < 1000;
}

// Seit 1.1295.1 (Patrick 17. Dezember 2026: „170327 funktioniert noch
// nicht“): Felder, die ein Datum beim Tippen gleich prüfen, setzten das
// halbe Jahr zurück, z. B. „Bis“ im Auftragsfenster auf „Von“, weil
// 0002-03-17 vor dem Start liegt. Dann ging die Eingabe verloren. Darum
// sieht die App ein Jahr unter 1000 unterwegs gar nicht erst; erst beim
// Verlassen oder mit Enter kommt das fertige Datum an.
function halbesJahrZurueckhalten(e) {
  if (!durchlassen && halbesJahr(e.target)) e.stopImmediatePropagation();
}

function kurzeingabeFertig(feld) {
  if (!feld || feld.tagName !== "INPUT" || feld.readOnly || feld.disabled) return;
  if ((feld.type || "").toLowerCase() === "date") {
    const neu = kurzJahrKorrigieren(feld.value);
    if (neu) wertSetzen(feld, neu);
    // Jahr 100 bis 999 lässt sich nicht deuten: dann bekommt die App den
    // Wert wie früher, damit Anzeige und gespeicherter Wert gleich sind
    else if (halbesJahr(feld)) wertMelden(feld);
  } else if (istTextDatumsfeld(feld)) {
    const neu = ziffernDatum(feld.value);
    if (neu) wertSetzen(feld, neu);
  }
}

// =================================================================
//  Freies Tippen im Datumsfeld (seit 1.1300.1, Patrick 17. Dezember
//  2026: „ich will hier das format 170327 eingeben können, es geht immer
//  noch nicht“, Fälligkeiten im ERP-Auftrag). Das Datumsfeld des Browsers
//  springt beim Tippen von Teil zu Teil (TT, MM, JJJJ); wo der Klick
//  landet, entscheidet, wohin die Ziffern gehen, und die App bekommt
//  unterwegs halbe Daten (Jahr 0002) oder setzt das Feld beim Neuzeichnen
//  wieder leer. Darum wird das Feld bei der ersten getippten Ziffer kurz
//  zum gewöhnlichen Textfeld: man tippt 170327, 17032027, 17.03.27, 1703
//  (Jahr bleibt) oder 17 (nur der Tag). Beim Verlassen oder mit Enter
//  wird es wieder ein Datumsfeld mit dem fertigen Datum, Escape bricht
//  ab. Kalender-Knopf und Pfeiltasten bleiben wie vom Browser.
// =================================================================

// Getippter Text → ISO-Datum, alt = bisheriger Wert (für Monat/Jahr)
export function freiesDatum(text, alt) {
  const s = String(text || "").trim().replace(/[,/\s-]+/g, ".");
  if (!s) return "";
  const basis = /^\d{4}-\d{2}-\d{2}$/.test(alt || "") && +alt.slice(0, 4) >= 1900 ? alt : null;
  const h = new Date();
  const jAlt = basis ? +basis.slice(0, 4) : h.getFullYear();
  const mAlt = basis ? +basis.slice(5, 7) : h.getMonth() + 1;
  const iso = (j, mo, t) => { const g = gueltig(j, mo, t, { iso: true }); return g ? datumSchreiben(g.datum, { iso: true }) : null; };
  const jahr = (x) => (x.length <= 2 ? 2000 + +x : +x);
  let m = /^(\d{4})\.?(\d{2})\.?(\d{2})$/.exec(s);
  if (m && +m[1] >= 1900) return iso(+m[1], +m[2], +m[3]);
  m = /^(\d{2})(\d{2})(\d{2}|\d{4})$/.exec(s);
  if (m) return iso(jahr(m[3]), +m[2], +m[1]);
  m = /^(\d{2})(\d{2})$/.exec(s);
  if (m) return iso(jAlt, +m[2], +m[1]);
  m = /^(\d{1,2})$/.exec(s);
  if (m) return iso(jAlt, mAlt, +m[1]);
  m = /^(\d{1,2})\.(\d{1,2})\.?(\d{2}|\d{4})?$/.exec(s);
  if (m) return iso(m[3] ? jahr(m[3]) : jAlt, +m[2], +m[1]);
  return null;
}

let frei = null; // { feld, alt, beschreibung }

// Eingebaute value-Eigenschaft (auch für Felder in eigenen Browserfenstern)
function protoWert(feld) {
  const w = (feld.ownerDocument && feld.ownerDocument.defaultView) || window;
  return Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, "value");
}

function wertRoh(feld, wert) { protoWert(feld).set.call(feld, wert); }

function freiStarten(feld, ziffer) {
  const alt = feld.value;
  // Was React beim Neuzeichnen hineinschreibt, gilt während des Tippens nicht
  // (sonst ist das Feld nach jedem Neuzeichnen wieder leer)
  const eigen = Object.getOwnPropertyDescriptor(feld, "value");
  const proto = protoWert(feld);
  Object.defineProperty(feld, "value", {
    configurable: true, enumerable: eigen ? eigen.enumerable : true,
    get() { return proto.get.call(this); },
    set(v) { if (frei && frei.feld === this) return; (eigen && eigen.set ? eigen.set : proto.set).call(this, v); },
  });
  frei = { feld, alt, eigen };
  feld.type = "text";
  // React setzt beim Neuzeichnen auch type wieder auf "date" (und der Browser
  // leert dabei den Text): solange getippt wird, bleibt es ein Textfeld
  const typProto = Object.getOwnPropertyDescriptor((feld.ownerDocument.defaultView || window).HTMLInputElement.prototype, "type");
  Object.defineProperty(feld, "type", {
    configurable: true, enumerable: true,
    get() { return typProto.get.call(this); },
    set(v) { if (frei && frei.feld === this) return; typProto.set.call(this, v); },
  });
  feld.dataset.datumFrei = "";
  wertRoh(feld, ziffer);
  try { feld.setSelectionRange(1, 1); } catch { /* egal */ }
}

function freiBeenden(abbrechen) {
  const f = frei;
  if (!f) return;
  const feld = f.feld;
  const neu = abbrechen ? null : freiesDatum(proto_wert(feld), f.alt);
  frei = null;
  delete feld.type;
  feld.type = "date";
  delete feld.dataset.datumFrei;
  if (f.eigen) Object.defineProperty(feld, "value", f.eigen); else delete feld.value;
  if (neu == null || neu === f.alt) { wertRoh(feld, f.alt); return; }
  wertRoh(feld, neu);
  // Die App bekommt nur das fertige Datum (React merkt den Wechsel am alten Stand)
  wertMelden(feld);
}

function proto_wert(feld) { return protoWert(feld).get.call(feld); }

function freiTaste(e) {
  if (frei) {
    if (e.target !== frei.feld) return;
    if (e.key === "Enter" && !e.isComposing) freiBeenden(false);
    else if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); freiBeenden(true); }
    return;
  }
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
  if (!/^[0-9]$/.test(e.key)) return;
  const feld = e.target;
  if (!feld || feld.tagName !== "INPUT" || (feld.type || "").toLowerCase() !== "date") return;
  if (feld.readOnly || feld.disabled || feld.hasAttribute("data-ohne-datumtasten")) return;
  e.preventDefault();
  freiStarten(feld, e.key);
}

// Während des freien Tippens sieht die App keine Zwischenstände
function freiZurueckhalten(e) {
  if (frei && e.target === frei.feld && !durchlassen) e.stopImmediatePropagation();
}

export function datumTastenAnbinden(d) {
  if (!d || d.__datumTasten) return;
  d.__datumTasten = true;
  // Nach den Feldern selbst (Bubbling), damit eigene Tasten eines Felds vorgehen
  d.addEventListener("keydown", tasteVerarbeiten);
  // Kurzeingabe: im Einfangen, also bevor onBlur/Enter des Felds selbst das Datum verwendet
  d.addEventListener("focusout", (e) => kurzeingabeFertig(e.target), true);
  d.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.isComposing) kurzeingabeFertig(e.target); }, true);
  // Halbes Jahr unterwegs: vor React und vor den Feldern selbst abfangen
  d.addEventListener("input", halbesJahrZurueckhalten, true);
  d.addEventListener("change", halbesJahrZurueckhalten, true);
  // Freies Tippen: vor allem anderen (auch vor Enter/Escape der Fenster)
  d.addEventListener("keydown", freiTaste, true);
  d.addEventListener("input", freiZurueckhalten, true);
  d.addEventListener("change", freiZurueckhalten, true);
  d.addEventListener("focusout", (e) => { if (frei && e.target === frei.feld) freiBeenden(false); }, true);
}

if (typeof document !== "undefined") datumTastenAnbinden(document);
