// =================================================================
//  AUFTRAG AUS DEM HOFER-ERP AUF DER PLANWAND ZEIGEN
//  Seit 1.1297.0, Wunsch Patrick 17. Dezember 2026: „im erp im auftrag,
//  wenn ich im lieferplan bin, einen knopf ‚in der planwand anzeigen‘.
//  dann soll in der planwand der artikel markiert werden, aber noch
//  nicht geöffnet“.
//
//  Das ERP läuft als eigene App (…/erp/), die Planwand im HoferTool in
//  einem anderen Fenster. Darum spricht das ERP die offenen HoferTool-
//  Fenster über einen BroadcastChannel an: zuerst fragen, wer da ist,
//  dann zeigt nur das zuletzt benutzte Fenster den Balken (sonst sprängen
//  alle offenen Tabs zur Planwand). Antwortet keines, fragt das ERP, ob
//  die Planwand neu aufgehen soll; der Auftrag liegt dafür kurz im localStorage.
// =================================================================

const KANAL = "hofer-planwand-zeigen";
const MERK = "hofer-planwand-zeigen";
const FOKUS = "hofer-haupt-fokus";
const tabId = Math.random().toString(36).slice(2);

// ---------- Seite HoferTool (Planwand) ----------

// zeigen(id): Balken hervorheben ohne Auftragsfenster (balkenZeigen(id, true) aus app.js)
export function planwandZeigenEmpfangen(zeigen) {
  // Wann wurde dieses Fenster zuletzt benutzt? Das jüngste gewinnt.
  let zuletzt = document.hasFocus() ? Date.now() : 0;
  const merken = () => { zuletzt = Date.now(); };
  window.addEventListener("focus", merken);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) merken(); });
  document.addEventListener("pointerdown", merken, true);

  // Neuer Tab aus dem ERP: der Auftrag wartet im localStorage (höchstens 30 s alt)
  try {
    const m = JSON.parse(localStorage.getItem(MERK) || "null");
    if (m && m.id && Date.now() - m.zeit < 30000) { localStorage.removeItem(MERK); zeigen(m.id); }
  } catch (_) { /* ohne Speicher */ }

  if (typeof BroadcastChannel !== "function") return;
  const k = new BroadcastChannel(KANAL);
  k.onmessage = (e) => {
    const n = e.data || {};
    if (n.art === "wer") k.postMessage({ art: "da", frage: n.frage, tab: tabId, zuletzt });
    else if (n.art === "zeige" && n.tab === tabId && n.id) {
      zeigen(n.id);
      try { window.focus(); } catch (_) { /* egal */ }
    }
  };
}

// ---------- Seite ERP ----------

// Adresse des HoferTools aus der ERP-App (…/erp/ → …/)
function toolAdresse() {
  return location.href.split(/[?#]/)[0].replace(/[^/]*$/, "").replace(/erp\/$/, "") + "#/planwand";
}

// jobId zeigen; direkt: Funktion, wenn die Planwand im selben Programm läuft (Archiv, Prüfstand)
export async function planwandAuftragZeigen(jobId, direkt) {
  if (direkt) { direkt(jobId, true); return "hier"; }
  if (typeof BroadcastChannel === "function") {
    const k = new BroadcastChannel(KANAL);
    const frage = Math.random().toString(36).slice(2);
    const antworten = [];
    k.onmessage = (e) => { const n = e.data || {}; if (n.art === "da" && n.frage === frage) antworten.push(n); };
    k.postMessage({ art: "wer", frage });
    await new Promise((r) => setTimeout(r, 400));
    if (antworten.length) {
      const ziel = antworten.sort((a, b) => b.zuletzt - a.zuletzt)[0];
      k.postMessage({ art: "zeige", tab: ziel.tab, id: jobId });
      // Das HoferTool-Fenster nach vorne holen, wenn das ERP aus ihm geöffnet wurde
      try { if (window.opener && !window.opener.closed) window.opener.focus(); } catch (_) { /* fremdes Fenster */ }
      setTimeout(() => k.close(), 100);
      return "anderes";
    }
    k.close();
  }
  // Kein HoferTool-Fenster hat geantwortet. Nicht gleich ein Fenster öffnen: nach der Rückfrage
  // und der Wartezeit sperrt der Browser das als Pop-up (Patrick 17. Dezember 2026: „wo muss ich pop
  // ups erlauben“). Der Aufrufer fragt nach, ein frischer Klick darf dann ein Fenster öffnen.
  return "keiner";
}

// Planwand in einem neuen Fenster, direkt aus einem Klick aufrufen (sonst Pop-up-Sperre).
// Der Auftrag wartet im localStorage, das neue Fenster zeigt ihn beim Start.
export function planwandNeuOeffnen(jobId) {
  try { localStorage.setItem(MERK, JSON.stringify({ id: jobId, zeit: Date.now() })); } catch (_) { /* egal */ }
  return !!window.open(toolAdresse(), "hofer-haupt");
}

// Welcher Planwand-Auftrag gehört zur Auftragsposition? Zuerst über die FAs der Position
// (FA → daten.planwand.job_id bzw. jobs.fa_nr), sonst über die Artikelnummer (= Auftragsnummer
// auf der Planwand). Offene vor beendeten, laufende zuerst, sonst der nächste; bei beendeten der letzte.
export function planwandAuftragWaehlen(verknuepft, artikel) {
  const offen = (l) => l.filter((j) => !j.ended_at)
    .sort((a, b) => (b.laeuft ? 1 : 0) - (a.laeuft ? 1 : 0) || String(a.planned_from || "").localeCompare(String(b.planned_from || "")))[0];
  const letzter = (l) => [...l].sort((a, b) => String(b.planned_from || "").localeCompare(String(a.planned_from || "")))[0];
  return offen(verknuepft) || offen(artikel) || letzter(verknuepft) || letzter(artikel) || null;
}
