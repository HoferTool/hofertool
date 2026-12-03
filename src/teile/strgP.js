// Strg + P (am Mac Cmd + P) druckt das Blatt, nicht den Bildschirm.
//
// Ohne das druckte der Browser die ganze App: quer, mit der dunklen
// Leiste oben (Drucken, Speichern, Schliessen) und den Zoom-Knöpfen
// (Patrick, 3. Dezember 2026, Keyence-Bericht: „bei drucken nur seite,
// das überall eigentlich“). Ist ein Fenster mit einem Knopf „Drucken“
// offen, tut Strg + P jetzt dasselbe wie dieser Knopf: Betrachter
// (PDF, Bild, Excel), Prüfprotokoll, Einrichtblatt usw. drucken so nur
// die Seiten, hochkant oder quer wie das Blatt selbst.
//
// Genommen wird der oberste sichtbare Knopf: an seiner Mitte muss er
// selbst liegen, nicht ein anderes Fenster darüber. Knöpfe mit
// data-drucken gehen vor; sonst zählt die Aufschrift „Drucken“
// (auch mit 🖨 davor). Gibt es keinen, druckt der Browser wie bisher.

const AUFSCHRIFT = /^\s*(🖨\s*)?Drucken\s*(…|\.\.\.)?\s*$/;

function obenUndSichtbar(b) {
  if (b.disabled || !b.isConnected) return false;
  const r = b.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  const x = r.left + r.width / 2, y = r.top + r.height / 2;
  if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return false;
  const da = document.elementFromPoint(x, y);
  return !!da && (da === b || b.contains(da));
}

export function druckKnopfFinden() {
  const mitMarke = [...document.querySelectorAll("[data-drucken]")].filter(obenUndSichtbar);
  if (mitMarke.length) return mitMarke[mitMarke.length - 1];
  const andere = [...document.querySelectorAll("button")]
    .filter((b) => AUFSCHRIFT.test(b.textContent || "") && obenUndSichtbar(b));
  return andere.length ? andere[andere.length - 1] : null;
}

addEventListener("keydown", (e) => {
  if (e.defaultPrevented || e.altKey || e.shiftKey) return;
  if (!(e.ctrlKey || e.metaKey) || (e.key !== "p" && e.key !== "P")) return;
  const knopf = druckKnopfFinden();
  if (!knopf) return;
  e.preventDefault();
  knopf.click();
}, true);
