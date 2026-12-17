// Zeichnung zur HOCO Nr. ansehen, jederzeit aus Protokoll, Checkliste und
// Vorlage (Wunsch Patrick 27. November 2026: „zum Ansehen und Nachschauen“).
// Seit 1.1079.0 eigene Datei und überall in den Prüfberichten, auch in den Listen
// und im Masse-Blatt (Patrick 4. Dezember 2026: „Zeichnungen öffnen soll überall möglich sein“).
// Nicht für Externe.
import { alt } from "../../bruecke.jsx";
import { dokZeigen } from "../../teile/DokAbruf.jsx";

export async function zeichnungZeigen(hoco) {
  try {
    const { data } = await alt.db.from("hoco_parts").select("zeichnung_url").eq("hoco_nr", hoco).maybeSingle();
    dokZeigen({ art: "zeichnung", titel: "Zeichnung " + hoco, adresse: (data && data.zeichnung_url) || null, hoco });
  } catch (f) { alt.meldung("Zeichnung ging nicht: " + String((f && f.message) || f), "fehler"); }
}

// klein: nur das Zeichen 📄, für Zeilen in Listen; der Tipp öffnet nur die Zeichnung, nicht die Zeile
export function ZeichnungKnopf({ hoco, klein }) {
  if (!hoco || alt.istExtern()) return null;
  return <button type="button" className={"knopf knopf--klein" + (klein ? " pb-zeichnung-klein" : "")} data-pbzeichnung={hoco}
    title={"Zeichnung " + hoco + " ansehen"}
    onClick={(e) => { e.stopPropagation(); zeichnungZeigen(hoco); }}>{klein ? "📄" : "📄 Zeichnung"}</button>;
}

// Zeichnung beim Öffnen eines Prüfberichts von selbst in einem eigenen Browser-Tab
// (seit 1.1295.0, Wunsch Patrick 17. Dezember 2026: „wenn man einen Bericht öffnet,
// soll automatisch die Zeichnung dazu in einem separaten Tab aufgehen“).
// - Nur am PC mit Maus: am iPad oder Handy würde ein neuer Tab die App verdecken.
// - Immer derselbe Tab („hofer-zeichnung“), damit sich nicht bei jedem Bericht ein
//   weiterer Tab ansammelt; man kann ihn auf den zweiten Bildschirm ziehen.
// - Der Tab wird sofort im Klick geöffnet (sonst sperrt der Popup-Blocker, weil die
//   Adresse erst aus der Datenbank kommt) und danach mit der Zeichnung gefüllt.
// - Eine Seite mit eigenem Titel „Zeichnung 12345“ statt der nackten PDF-Adresse,
//   damit man den Tab in der Leiste erkennt.
const TAB = "hofer-zeichnung";
const mitMaus = () => !!(window.matchMedia && window.matchMedia("(pointer: fine)").matches);
const escH = (t) => String(t == null ? "" : t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

function tabSchreiben(w, titel, inhalt) {
  try {
    const d = w.document;
    d.open();
    d.write("<!DOCTYPE html><html lang=\"de\"><head><meta charset=\"utf-8\"><title>" + escH(titel) + "</title>"
      + "<style>html,body{margin:0;height:100%;background:#525659;font-family:system-ui,sans-serif;color:#fff}"
      + "iframe{border:0;width:100%;height:100%;display:block}img{display:block;max-width:100%;margin:0 auto;background:#fff}"
      + ".h{display:flex;align-items:center;justify-content:center;height:100%;font-size:20px}</style></head><body>"
      + inhalt + "</body></html>");
    d.close();
    return true;
  } catch (f) { return false; } // Tab zeigt schon eine fremde Seite: dann nur umleiten
}

export function zeichnungImTab(hoco) {
  if (!hoco || alt.istExtern() || !mitMaus()) return;
  let w = null;
  try { w = window.open("", TAB); } catch (f) { w = null; }
  if (!w) { alt.meldung("Zeichnung konnte nicht im eigenen Tab aufgehen (Popup-Blocker). Pop-ups für das Hofer Tool erlauben oder 📄 Zeichnung tippen.", "warn"); return; }
  const titel = "Zeichnung " + hoco;
  tabSchreiben(w, titel, "<div class=\"h\">" + escH(titel) + " wird geladen …</div>");
  (async () => {
    let adresse = null;
    try {
      const { data } = await alt.db.from("hoco_parts").select("zeichnung_url").eq("hoco_nr", hoco).maybeSingle();
      adresse = (data && data.zeichnung_url) || null;
    } catch (f) { /* unten „keine Zeichnung“ */ }
    if (!adresse) { tabSchreiben(w, titel, "<div class=\"h\">Keine Zeichnung zu " + escH(hoco) + " vorhanden</div>"); return; }
    const bild = /\.(png|jpe?g|gif|webp|bmp)$/i.test(String(adresse).split(/[?#]/)[0]);
    const inhalt = bild ? "<img src=\"" + escH(adresse) + "\" alt=\"" + escH(titel) + "\">"
      : "<iframe src=\"" + escH(alt.pdfGanz ? alt.pdfGanz(adresse) : adresse) + "\" title=\"" + escH(titel) + "\"></iframe>";
    if (!tabSchreiben(w, titel, inhalt)) { try { w.location.href = adresse; } catch (f) { /* Tab zu */ } }
  })();
}
