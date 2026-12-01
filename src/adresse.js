// =================================================================
//  HOFERTOOL-APP NUR FÜR index.html (seit 1.995.2, Patrick 1. Dezember
//  2026: HOFER-ERP liess sich nicht installieren, Chrome bot nur „In App
//  öffnen“). Das Manifest der HoferTool-App gilt seither nur noch für
//  …/hofertool/index.html statt für alles unter …/hofertool/. So zählt
//  Chrome die eigenen Apps HOFER-ERP (…/erp/) und HOFERTIME (…/hofertime/)
//  nicht mehr zum HoferTool. Wer die kurze Adresse …/hofertool/ öffnet,
//  bekommt darum gleich …/index.html in die Adresszeile, sonst stünde die
//  Seite ausserhalb ihrer eigenen App.
// =================================================================
try {
  const p = location.pathname;
  if (p.endsWith("/") && !/\/(erp|hofertime)\/$/.test(p)) {
    history.replaceState(history.state, "", p + "index.html" + location.search + location.hash);
  }
} catch (f) { /* egal */ }
