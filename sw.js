// =================================================================
//  sw.js — hält die App auf dem Gerät, damit sie ohne Netz startet
//
//  Liegt in public/ und wird beim Bauen neben die index.html kopiert.
//  Beim Bauen trägt vite.config.js die Liste aller Dateien der App
//  ein (DATEIEN). Die werden beim Einrichten auf einmal geholt, damit
//  das Tablet schon nach dem ersten Besuch ohne Netz startet.
//
//  Die Seite selbst kommt immer zuerst frisch aus dem Netz (damit
//  neue Versionen sofort kommen) und nur ohne Verbindung aus der
//  Ablage. Die Programmdateien unter assets/ tragen eine Prüfsumme im
//  Namen und ändern sich darum nie: einmal geholt, immer gültig.
//
//  Die Daten selbst merkt sich die App in einem eigenen Speicher,
//  darum kümmert sich dieses Skript nicht.
// =================================================================

const DATEIEN = ["./app.webmanifest","./assets/3MFLoader-LjALQTgj.js","./assets/Ansicht-BYXXQnWK.js","./assets/ArtikelFenster-leMjPUBf.js","./assets/ArtikelModell-CE6zqzXq.js","./assets/AuditPlan-46Olu9S6.js","./assets/Belege-CPMjVZW9.js","./assets/Betrachter-ibqE5VxF.js","./assets/Blatt-BfUmYH3S.js","./assets/Blatt-CDuTMasv.js","./assets/BohrenFraesen-BnRMoYAq.js","./assets/BohrenFraesen-G9wFA_Bc.js","./assets/CAchse-XBINagv5.js","./assets/CamWz3DGross-D01zliyr.js","./assets/ColladaLoader-D9rmrm-V.js","./assets/ColladaLoader-PhXzlI0N.js","./assets/Diagramm-CxBW8Rig.js","./assets/Diktat-DU-aHo28.js","./assets/DruckEinstellungen-59pylRJf.js","./assets/DruckEinstellungen-B2rQjObj.js","./assets/DruckVorschau-Ba5p0ZCC.js","./assets/DruckVorschau-DRWX8oLp.js","./assets/Dxf-wIo28TEH.js","./assets/Entgraten-CQbaSPUs.js","./assets/ErpInhalt-DiQCV2qC.js","./assets/FBXLoader-DIMhUUk4.js","./assets/FaArbeitsplan-CczJ_WPQ.js","./assets/FaKontrollen-CUUY5HcF.js","./assets/FaKontrollen-DLRhkmgB.js","./assets/Fenster-VGiOZpMs.js","./assets/GLTFLoader-BOWpu-6W.js","./assets/Gravur-Kg5TWlDp.js","./assets/HoferCam-BkRc-kBP.js","./assets/KMZLoader-BlMmv_Hw.js","./assets/Kontur-Dlq-gfk_.js","./assets/Kreditoren-BkrX8pQm.js","./assets/Lieferanten--QTfjWwa.js","./assets/MTLLoader-uNZIkfYK.js","./assets/Messberichte-OihNeoYa.js","./assets/NcAblage-Cc7oR4S5.js","./assets/NcFunktionen-Cxu94mMn.js","./assets/NeuesTutorial-LorGUB5n.js","./assets/OBJLoader-DkOMfyAX.js","./assets/PLYLoader-Cl0-gvnI.js","./assets/PdfAnsicht-BND62IZh.js","./assets/PdfAnsicht-DIkcy9E1.js","./assets/Planer-CcvsdrSS.js","./assets/Planer-DydtSvbY.js","./assets/Pruefberichte-CYLxY0zp.js","./assets/QmAlternativ-C4MwlJfw.js","./assets/QmAlternativ-C9mPTeF8.js","./assets/Reklamationen-CvP3z_-3.js","./assets/RkMassnahmen-bxlAz6Og.js","./assets/STLLoader-DDHQSKSR.js","./assets/SolarFenster-CkIj8qhc.js","./assets/Spiel-BMFGDzTY.js","./assets/Spiel-CLbqYXMY.css","./assets/Step3D-D8AAbRNf.js","./assets/Suchfeld-CucS5N-1.js","./assets/TDSLoader-Cb5Nr5Kk.js","./assets/TextFeld-BNsC0BDf.js","./assets/TextFeld-r1VIxdUn.js","./assets/VRMLLoader-Bwc885u4.js","./assets/Werkzeug-CXmnWCP1.js","./assets/Werkzeuge508-BGgB_KQ-.js","./assets/Werkzeuge508-v37KShH9.js","./assets/Wichteln-BNAi-Za1.js","./assets/Winter-CK2STCjc.js","./assets/ZaFenster-BkvlEamY.js","./assets/ZaFenster-DEgjE7bU.js","./assets/abMail-B6hdvk7M.js","./assets/abMail-ykw1ukgM.js","./assets/achtdBlatt-B5fTHxr6.js","./assets/achtdBlatt-ByS01nT4.js","./assets/achtdPdf-dezPYaWU.js","./assets/allein-9DJi58Jm.js","./assets/angebotMail-BwjuSi5G.js","./assets/angebotMail-CLcS0hTX.js","./assets/aufzaehlung-fddJ8vXi.js","./assets/bambu-CEVv1_ba.js","./assets/bambu-profile-BrhuYGai.js","./assets/bestellFoto-CcZObuY_.js","./assets/bestellFoto-Co1CfpFa.js","./assets/bestellMail-Bt-qasve.js","./assets/briefkopf-DNcyNDLJ.js","./assets/briefkopf-rUur-3BJ.js","./assets/browser-CkzHRzYu.js","./assets/browser-DkwGHqUD.js","./assets/bruecke-7xtTEsOE.js","./assets/bruecke-gGqzbwnt.js","./assets/carlito-bold-Cfq6lcRJ.woff2","./assets/carlito-bolditalic-UyiHp-iF.woff2","./assets/carlito-italic-B9XRfGSS.woff2","./assets/carlito-regular-BRY9n6-b.woff2","./assets/checklistePdf-Bh1dE22k.js","./assets/checklistePdf-CNM0ziYI.js","./assets/dist-3ONPUkem.js","./assets/druckEinst-DfImxTZz.js","./assets/druckEinst-TzWU23kS.js","./assets/eigenesFenster-Chm-nLgp.js","./assets/erp-C_YboXAP.js","./assets/erp-Da3KFK_v.js","./assets/erpRechte-BeaEbMuN.js","./assets/erpRechte-DjJz-GG_.js","./assets/erpReiter-DDYAE9YS.js","./assets/es-BkQb7FGz.js","./assets/excelEinlesen-BjJP51y0.js","./assets/excelEinlesen-CBH8bbRb.js","./assets/exceljs.min-C1j2HQXe.js","./assets/faDaten-BOfa3FPG.js","./assets/faDaten-DCz-Fkei.js","./assets/faDrucken-BlsrVykI.js","./assets/faDrucken-eVpvFsrN.js","./assets/faSignatur-O4Bf_A8q.js","./assets/faStand-CHFd-ca8.js","./assets/faStand-Ca79L01P.js","./assets/face-api.esm-CAOM8KdR.js","./assets/feste-DGDXUEEX.js","./assets/fflate.module-DLDs1eXw.js","./assets/formularSeiten-Dncz10vU.js","./assets/formulare-_Am6g5dz.js","./assets/geometrie-4A5qT9Mx.js","./assets/html2canvas-ez4nNFqA.js","./assets/html2canvas-pro.esm-BE42gwkm.js","./assets/html2canvas-pro.esm-BL1BuLrA.js","./assets/index-BSYwAXJR.css","./assets/index-BxsLrPfX.js","./assets/index.es-Cs58eE5-.js","./assets/jsQR-BA6uQ1sY.js","./assets/jspdf.es.min-CJhdme-F.js","./assets/jsx-runtime-D3F0h15I.js","./assets/jszip.min-B7Fa2WXl.js","./assets/jszip.min-DLb7WCp0.js","./assets/kontur-YQxgpUuC.js","./assets/kreditoren-C97RvRTi.js","./assets/kreditoren-cCro4A-C.js","./assets/leerProtokoll-Deghsgo0.js","./assets/lieferantenListe-CkKiQxmV.js","./assets/lokalZurueck-BvCpB7i0.js","./assets/mahnbilder-Bx9CjrV2.js","./assets/material-CfASQcpo.js","./assets/material-cVCHg7-G.js","./assets/mbKatalog-DGYqFE78.js","./assets/mbPdf-CLu1lMi7.js","./assets/modulFehler-BWp3ui78.js","./assets/modulTab-B1sa5OxE.js","./assets/notfallInhalt-iZOuUNkr.js","./assets/notizPdf-CJtC2aWJ.js","./assets/pdf-C1bhXXkb.js","./assets/pdf.worker-BMjmTLn3.mjs","./assets/pdf.worker-x0YVaABR.js","./assets/pdfMachen-BpaBQcEZ.js","./assets/planer-Dgo_-JO1.js","./assets/planerErp-5rtVddZW.js","./assets/preload-helper-BaNbYf_w.js","./assets/prodSelbst-BEZGf1I2.js","./assets/prodSelbst-CoZz7LRz.js","./assets/pruefbericht-DK4KdRU8.js","./assets/pruefbericht-DPH9h1Gq.js","./assets/purify.es-B7SQ8EAD.js","./assets/qmAlt-Cx2S4LOI.js","./assets/qmAlt-D_n3j7oW.js","./assets/qrcode-BulHVqWx.js","./assets/qrcode-Bz1-Tz39.js","./assets/rechnungMail-BGU3FlWh.js","./assets/rechnungMail-CdZacVhe.js","./assets/rkMassnahmen-CjFM4gvZ.js","./assets/rolldown-runtime-C0FnF6B9.js","./assets/sicherung-Dhbq6TWB.js","./assets/spaceMaus-BYrIWafU.js","./assets/src-SuYvKHvm.js","./assets/step-B9_fAH7k.js","./assets/step-Dkvm5rcY.js","./assets/stepLesen-DwYdqrjb.js","./assets/tagessummen-Dd4HlYtT.js","./assets/teile-CrM-SgP_.js","./assets/three.module-WTXWCljJ.js","./assets/typeof-B5XbjTb1.js","./assets/visitenkarte-CITDuW09.js","./assets/vorschriftenRk-CZZnni-Z.js","./assets/vorschriftenRk-caB0YTAm.js","./assets/waschprog-DpoJnOUx.js","./assets/wbg-B35T68UX.js","./assets/xlsx-BKER4Xe2.js","./assets/zInkrement-DQZH-SQZ.js","./assets/za-v5t5lR36.js","./assets/zeichenListe--DG0N1rI.js","./assets/zeichnungNr-dsdpWVMz.js","./assets/zeichnungNr-tI8RKAL2.js","./assets/zeitAuswertung-BESOuVk6.js","./assets/zeitAuswertung-CRLiFmLg.js","./einlagen/earcut.min.js","./einlagen/index.html","./einlagen/step.js","./erp/app.webmanifest","./erp/icon-192.png","./erp/icon-512-maskable.png","./erp/icon-512.png","./erp/index.html","./hofertime/app.webmanifest","./hofertime/icon-192.png","./hofertime/icon-512-maskable.png","./hofertime/icon-512.png","./hofertime/index.html","./icon-192.png","./icon-512-maskable.png","./icon-512.png","./index.html","./logo-empfang.png","./logo-weiss.svg","./logo.png","./pdfjs/jbig2.wasm","./pdfjs/openjpeg.wasm","./pdfjs/qcms_bg.wasm","./pdfjs/standard_fonts/FoxitDingbats.pfb","./pdfjs/standard_fonts/FoxitFixed.pfb","./pdfjs/standard_fonts/FoxitFixedBold.pfb","./pdfjs/standard_fonts/FoxitFixedBoldItalic.pfb","./pdfjs/standard_fonts/FoxitFixedItalic.pfb","./pdfjs/standard_fonts/FoxitSerif.pfb","./pdfjs/standard_fonts/FoxitSerifBold.pfb","./pdfjs/standard_fonts/FoxitSerifBoldItalic.pfb","./pdfjs/standard_fonts/FoxitSerifItalic.pfb","./pdfjs/standard_fonts/FoxitSymbol.pfb","./pdfjs/standard_fonts/LICENSE_FOXIT","./pdfjs/standard_fonts/LICENSE_LIBERATION","./pdfjs/standard_fonts/LiberationSans-Bold.ttf","./pdfjs/standard_fonts/LiberationSans-BoldItalic.ttf","./pdfjs/standard_fonts/LiberationSans-Italic.ttf","./pdfjs/standard_fonts/LiberationSans-Regular.ttf","./samsung/hoferempfang.wgt","./samsung/sssp_config.xml"];
// Die Ablage trägt den Pfad im Namen. So kommen sich die Live-App und
// die Vorschau unter .../vorschau/ auf demselben Gerät nicht in die
// Quere: Jede räumt nur ihre eigenen alten Fassungen weg.
const BEREICH = new URL(self.registration.scope).pathname;
const VORSILBE = "hofer-app-" + BEREICH + "-";
const HUELLE = VORSILBE + "qhd98j";
// Die Ablage der früheren Einzeldatei-App (hofer-huelle-…) räumt nur
// die Live-App weg, sobald sie selbst diese Fassung ist.
const IST_VORSCHAU = /\/(vorschau|test)\/$/.test(BEREICH);

// Neue Fassung einrichten (Patrick 5. November 2026: „lädt alles sehr
// lange“). Vorher holte jedes Gerät bei jeder neuen Fassung alle rund
// 10 MB auf einmal neu, gleichzeitig mit dem Start der App. Jetzt kommt
// jede Programmdatei, die sich nicht geändert hat (gleicher Name =
// gleicher Inhalt), aus der Ablage der alten Fassung, und nur Neues aus dem Netz,
// höchstens drei Dateien zugleich, damit die App selbst Vorrang hat.
async function einrichten() {
  const c = await caches.open(HUELLE);
  const namen = (await caches.keys()).filter((n) => n.startsWith(VORSILBE) && n !== HUELLE);
  const alte = await Promise.all(namen.map((n) => caches.open(n)));
  const offen = [];
  for (const d of DATEIEN) {
    // Nur Programmdateien unter assets/ tragen eine Prüfsumme im Namen.
    // Andere (Logo, Einlagen, Archiv) können sich bei gleichem Namen ändern.
    let gemerkt = null;
    if (d.startsWith("./assets/")) {
      for (const a of alte) { gemerkt = await a.match(d); if (gemerkt) break; }
    }
    if (gemerkt) await c.put(d, gemerkt);
    else offen.push(d);
  }
  const holen = async () => {
    while (offen.length) {
      const d = offen.shift();
      try {
        const r = await fetch(d, { cache: "no-cache" });
        if (r.ok) await c.put(d, r);
      } catch (f) { /* beim nächsten Gebrauch */ }
    }
  };
  await Promise.all([holen(), holen(), holen()]);
  try { const s = await fetch("./"); if (s.ok) await c.put("./", s); } catch (f) { /* egal */ }
}

self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(einrichten().catch(() => { /* beim ersten Mal egal */ }));
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    const namen = await caches.keys();
    await Promise.all(namen
      .filter((n) => (n.startsWith(VORSILBE) && n !== HUELLE)
        || (!IST_VORSCHAU && n.startsWith("hofer-huelle-")))
      .map((n) => caches.delete(n)));
    // Push-Mitteilungen sind seit 1.83.0 weg (Wunsch Patrick 16. Oktober
    // 2026): ein altes Abo auf dem Gerät abmelden, damit nichts mehr kommt.
    if (!IST_VORSCHAU && self.registration.pushManager) {
      try {
        const abo = await self.registration.pushManager.getSubscription();
        if (abo) await abo.unsubscribe();
      } catch (f) { /* egal */ }
    }
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (e) => {
  const anfrage = e.request;
  if (anfrage.method !== "GET") return;
  const url = new URL(anfrage.url);

  // Daten von Supabase: nicht hier, das macht die App selbst
  if (/supabase\.co$/.test(url.hostname)) return;
  // Ebenso der eigene Server: seit 1.1255.0 kommt die App im Haus auch
  // von https://api.hofertool.ch:9443/, gleicher Name wie die Datenbank.
  // Deren Antworten dürfen nie als Seite oder Programmdatei gemerkt werden.
  if (url.hostname === "api.hofertool.ch" && /^\/(rest|auth|realtime|functions|graphql|pg)\//.test(url.pathname)) return;

  // Die Vorschau der neuen Fassung unter .../vorschau/ hat ihren eigenen
  // Helfer. Ohne diese Zeile würde ihre Seite hier als gemerkte Fassung
  // der Live-App abgelegt und ohne Netz statt der Live-App erscheinen.
  // Dasselbe für die Test-Fassung unter .../test/.
  if (url.pathname.includes("/vorschau/") || url.pathname.includes("/test/")) return;
  // Die Abstimmseite für den QR-Code (public/abstimmen/) läuft ohne App
  // und ohne Anmeldung, immer frisch aus dem Netz.
  if (url.pathname.includes("/abstimmen/")) return;
  // SÜMI Bestell-App (public/suemi/): eigene Testseite, nicht Teil der
  // App, immer frisch aus dem Netz (Patrick 24. November 2026).
  if (url.pathname.includes("/suemi/")) return;

  // Einlagen Gen ist eine eigene Seite im Rahmen (public/einlagen/). Sie
  // darf nie als Seite der App abgelegt werden, sonst startet ohne Netz
  // der Konturscanner statt der App. Erst das Netz, sonst die eigene.
  if (url.pathname.includes("/einlagen/") && !/\.js$/.test(url.pathname)) {
    e.respondWith((async () => {
      const c = await caches.open(HUELLE);
      try {
        const frisch = await fetch(anfrage);
        if (frisch.ok) c.put(anfrage, frisch.clone());
        return frisch;
      } catch (f) {
        return (await c.match(anfrage, { ignoreSearch: true })) || (await c.match("./einlagen/index.html")) || Response.error();
      }
    })());
    return;
  }

  // Die Seite: erst das Netz, sonst die gemerkte Fassung
  if (anfrage.mode === "navigate" || url.pathname.endsWith("/index.html")
      || url.pathname.endsWith("/")) {
    const zeit = /\/hofertime\/(index\.html)?$/.test(url.pathname);
    // HOFER-ERP (…/erp/, seit 1.995.0) ebenso eine eigene Seite
    const erp = /\/erp\/(index\.html)?$/.test(url.pathname);
    e.respondWith((async () => {
      try {
        // Immer beim Server nachfragen (no-cache), nie die Seite ungefragt
        // aus dem Zwischenspeicher des Browsers: sonst kam beim Neuladen
        // bis zehn Minuten die alte Fassung (Patrick 13. November 2026)
        let frisch;
        try { frisch = await fetch(anfrage.url, { cache: "no-cache", credentials: "same-origin" }); }
        catch (f) { frisch = await fetch(anfrage); }
        const c = await caches.open(HUELLE);
        // HOFERTIME (…/hofertime/) ist eine eigene Seite mit eigenem Manifest,
        // sie darf die Seite der App nie ersetzen (seit 1.627.1)
        if (frisch.ok) c.put(zeit ? "./hofertime/index.html" : erp ? "./erp/index.html" : "./index.html", frisch.clone());
        return frisch;
      } catch (f) {
        const c = await caches.open(HUELLE);
        if (zeit) { const z = await c.match("./hofertime/index.html"); if (z) return z; }
        if (erp) { const z = await c.match("./erp/index.html"); if (z) return z; }
        return (await c.match("./index.html")) || (await c.match("./")) || Response.error();
      }
    })());
    return;
  }

  // Programmdateien, Bibliotheken, Schriften, Bilder: einmal holen,
  // dann behalten
  if (/cdn\.jsdelivr\.net|esm\.sh|cdnjs\.cloudflare\.com|fonts\.(googleapis|gstatic)\.com/.test(url.hostname)
      || /\/assets\//.test(url.pathname)
      || /\.(png|svg|webmanifest|woff2?|js|css)$/.test(url.pathname)) {
    e.respondWith((async () => {
      const c = await caches.open(HUELLE);
      const gemerkt = await c.match(anfrage);
      if (gemerkt) return gemerkt;
      try {
        const frisch = await fetch(anfrage);
        if (frisch.ok) c.put(anfrage, frisch.clone());
        return frisch;
      } catch (f) { return Response.error(); }
    })());
  }
});

