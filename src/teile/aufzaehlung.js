// =================================================================
//  AUFZÄHLUNG IN BEARBEITBAREN FELDERN
//  Wunsch Patrick 14. Dezember 2026: „man soll bei wartungen eine
//  auflistung machen können, mit dem zeichen und so, sollte auch gleich
//  bei farbpalette hinzugefügt werden“.
//
//  Die Felder speichern reinen Text mit Zeilenumbrüchen (dazu höchstens
//  Farbe, Dicke, Grösse). Darum ist eine Aufzählung hier einfach ein
//  Zeichen vorne an jeder Zeile: „• “ oder „1. “, „2. “ … So braucht es
//  keine neue Spalte und keine Änderung am Speichern, und Druck, Pad
//  und Bildschirmschoner zeigen sie ohne weiteres.
//    - Knopf antippen: die Zeile mit der Schreibmarke bzw. alle
//      markierten Zeilen bekommen das Zeichen; haben sie es schon alle,
//      geht es wieder weg (wie in Word).
//    - Enter in einer Zeile mit Zeichen macht die nächste Zeile gleich
//      mit dem Zeichen (Nummer + 1); Enter in einer leeren Zeile mit
//      Zeichen beendet die Aufzählung.
// =================================================================
const PUNKT = "• ";
const MUSTER = /^(•\s|\d{1,3}\.\s)/;

// Der Text des Felds Zeichen für Zeichen, je mit seiner Stelle im DOM.
// Zeilenumbrüche können ein <br>, ein neuer <div>/<p> oder (je nach
// Browser und Feld) ein „\n“ im Text selbst sein, wie in htmlSauber.
function zeichenVon(feld) {
  const z = [];
  const gehen = (el, oben) => {
    el.childNodes.forEach((k, i) => {
      if (k.nodeType === 3) {
        for (let j = 0; j < k.nodeValue.length; j++) z.push({ c: k.nodeValue[j] === "\u00a0" ? " " : k.nodeValue[j], node: k, off: j, text: true });
        return;
      }
      if (k.nodeType !== 1) return;
      if (k.tagName === "BR") { z.push({ c: "\n", node: el, off: i }); return; }
      const block = k.tagName === "DIV" || k.tagName === "P";
      if (block && (i > 0 || !oben) && z.length && z[z.length - 1].c !== "\n") z.push({ c: "\n", node: k, off: 0 });
      gehen(k, false);
    });
  };
  gehen(feld, true);
  return z;
}
const textVon = (z) => z.map((x) => x.c).join("");

// Stelle im DOM vor dem Zeichen i (bzw. am Ende)
function stelle(feld, z, i) {
  if (i < z.length) return { node: z[i].node, off: z[i].off };
  const l = z[z.length - 1];
  if (l && l.text) return { node: l.node, off: l.off + 1 };
  return { node: feld, off: feld.childNodes.length };
}

// Wie viele Zeichen vor dieser Stelle im DOM liegen
function offsetVon(feld, z, node, off) {
  const r = feld.ownerDocument.createRange();
  r.setStart(node, off); r.collapse(true);
  let n = 0;
  for (const x of z) { if (r.comparePoint(x.node, x.off) < 0) n++; else break; }
  return n;
}

// Zeilen als [anfang, ende] im Text
function zeilenBereiche(text) {
  const raus = [];
  let a = 0;
  text.split("\n").forEach((t) => { raus.push({ a, e: a + t.length, t }); a += t.length + 1; });
  return raus;
}

function wegNehmen(z, i, n) {
  // von hinten, damit die Stellen davor gültig bleiben
  for (let k = i + n - 1; k >= i; k--) if (z[k] && z[k].text) z[k].node.deleteData(z[k].off, 1);
}
function einsetzen(feld, z, i, text) {
  const d = feld.ownerDocument;
  const s = stelle(feld, z, i);
  if (s.node.nodeType === 3) { s.node.insertData(s.off, text); return; }
  const r = d.createRange(); r.setStart(s.node, s.off); r.collapse(true);
  r.insertNode(d.createTextNode(text));
}
function markeSetzen(feld, i) {
  const d = feld.ownerDocument;
  const z = zeichenVon(feld);
  const s = stelle(feld, z, Math.min(i, z.length));
  const r = d.createRange(); r.setStart(s.node, s.off); r.collapse(true);
  const sel = d.getSelection();
  if (sel) { sel.removeAllRanges(); sel.addRange(r); }
  return r;
}

// art: "punkt" oder "nummer". bereich: die (gemerkte) Markierung im Feld.
// Gibt die neue Schreibmarke zurück oder null, wenn nichts ging.
export function aufzaehlung(feld, bereich, art) {
  if (!feld || !bereich || !feld.contains(bereich.commonAncestorContainer)) return null;
  const z = zeichenVon(feld);
  const text = textVon(z);
  const von = offsetVon(feld, z, bereich.startContainer, bereich.startOffset);
  const bis = bereich.collapsed ? von : offsetVon(feld, z, bereich.endContainer, bereich.endOffset);
  const alle = zeilenBereiche(text);
  // Zeilen, die die Markierung berührt; endet sie ganz vorne an einer
  // Zeile, zählt diese nicht mehr dazu
  let betroffen = alle.filter((l) => l.e >= von && (l.a <= bis) && !(bis > von && l.a === bis && l.a > von));
  if (betroffen.length > 1) betroffen = betroffen.filter((l) => l.t.trim());
  if (!betroffen.length) return null;
  const hat = (l) => art === "punkt" ? /^•\s/.test(l.t) : /^\d{1,3}\.\s/.test(l.t);
  const weg = betroffen.every(hat);
  let ende = 0;
  for (let i = betroffen.length - 1; i >= 0; i--) {
    const l = betroffen[i];
    const m = MUSTER.exec(l.t);
    const vorne = weg ? "" : art === "punkt" ? PUNKT : (i + 1) + ". ";
    if (m) wegNehmen(z, l.a, m[0].length);
    if (vorne) einsetzen(feld, zeichenVon(feld), l.a, vorne);
    if (i === betroffen.length - 1) ende = l.e - (m ? m[0].length : 0) + vorne.length;
    else ende += vorne.length - (m ? m[0].length : 0);
  }
  feld.normalize();
  const r = markeSetzen(feld, ende);
  feld.dispatchEvent(new Event("input", { bubbles: true }));
  return r;
}

// Enter in einer Zeile mit Aufzählungszeichen: nächste Zeile gleich mit
// Zeichen. Gibt true zurück, wenn das Enter hier erledigt wurde.
export function aufzaehlungEnter(feld) {
  const d = feld.ownerDocument;
  const sel = d.getSelection();
  if (!sel || !sel.rangeCount) return false;
  const r = sel.getRangeAt(0);
  if (!r.collapsed || !feld.contains(r.startContainer)) return false;
  const z = zeichenVon(feld);
  const pos = offsetVon(feld, z, r.startContainer, r.startOffset);
  const l = zeilenBereiche(textVon(z)).find((x) => pos >= x.a && pos <= x.e);
  if (!l) return false;
  const m = MUSTER.exec(l.t);
  if (!m || pos < l.a + m[0].length) return false;
  if (!l.t.slice(m[0].length).trim()) {
    // leere Zeile mit Zeichen: Aufzählung beenden. Über den Browser
    // löschen, damit er die leere letzte Zeile richtig stehen lässt
    const a = stelle(feld, z, l.a), e = stelle(feld, z, l.e);
    const w = d.createRange(); w.setStart(a.node, a.off); w.setEnd(e.node, e.off);
    sel.removeAllRanges(); sel.addRange(w);
    if (!d.execCommand("delete")) { wegNehmen(z, l.a, l.t.length); markeSetzen(feld, l.a); feld.dispatchEvent(new Event("input", { bubbles: true })); }
    return true;
  }
  const nr = /^\d/.test(m[0]) ? (parseInt(m[0], 10) + 1) + ". " : PUNKT;
  d.execCommand("insertLineBreak");
  d.execCommand("insertText", false, nr);
  return true;
}

// Knöpfe und ihr Bild (in der MarkierLeiste und der Schreibleiste)
export const AUFZ_KNOEPFE = [["punkt", "Aufzählung mit Punkten"], ["nummer", "Nummerierte Aufzählung"]];
export function aufzSvg(a) {
  const zeilen = [2, 7, 12].map((y, i) => (a === "punkt"
    ? '<circle cx="2" cy="' + (y + 1) + '" r="1.6" fill="currentColor"/>'
    : '<text x="0" y="' + (y + 3) + '" font-size="5.5" font-weight="700" fill="currentColor" font-family="Arial,sans-serif">' + (i + 1) + "</text>")
    + '<rect x="6" y="' + (y + 0.2) + '" width="10" height="1.8" rx=".9" fill="currentColor"/>').join("");
  return '<svg width="16" height="15" viewBox="0 0 16 15" aria-hidden="true">' + zeilen + "</svg>";
}
