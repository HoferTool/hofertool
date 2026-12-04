// =================================================================
//  EB BEARBEITEN: ÜBERSICHT
//  Seit 1.1087.0 (Patrick 5. Dezember 2026: „sieht so leer aus …
//  mach mal alles“): über „Zuletzt bearbeitet“ Zahlen, was gerade an
//  den Maschinen läuft und was bald kommt, je mit Stand des
//  Einrichtblatts. Pro Zeile Bezeichnung, wer zuletzt bearbeitet hat
//  und ein kleines Bild der Zeichnung. Nicht für Externe (der ganze
//  Reiter ist für sie unsichtbar).
// =================================================================
import { useEffect, useRef, useState } from "react";
import { alt } from "../../bruecke.jsx";
import { dokZeigen } from "../../teile/DokAbruf.jsx";
import { pdfjs } from "../../teile/PdfAnsicht.jsx";

// Wie weit „Kommt bald“ in die Zukunft schaut, und wie viele Zeilen
const BALD_TAGE = 21;
const BALD_MAX = 12;

export const schl = (h, t) => h + "|" + t;

// Was gerade an den eigenen Maschinen läuft und was dort bald kommt
export function lageBerechnen(maschinen) {
  const lauf = alt.prod.auftraege || {};
  const eigen = new Map(maschinen.map((m) => [m.id, m]));
  const laeuft = maschinen.map((m) => ({ m, j: lauf[m.id] })).filter((x) => x.j && x.j.job_number);
  const laufendeIds = new Set(laeuft.map((x) => x.j.id));
  const heute = alt.isoDatum(new Date());
  const grenze = alt.plusTage(heute, BALD_TAGE);
  // Alte, nie gestartete Aufträge nicht ewig mitschleppen
  const ab = alt.plusTage(heute, -14);
  const bald = (alt.plan.auftraege || [])
    .filter((a) => a.plan_status === "geplant" && a.job_number && !a.ended_at && eigen.has(a.machine_id)
      && !laufendeIds.has(a.id) && String(a.planned_from || "").slice(0, 10) <= grenze
      && String(a.planned_from || "").slice(0, 10) >= ab)
    .sort((x, y) => String(x.planned_from || "").localeCompare(String(y.planned_from || "")))
    .slice(0, BALD_MAX)
    .map((j) => ({ m: eigen.get(j.machine_id), j }));
  return { laeuft, bald };
}

// Stand der Blätter und Angaben zu den HOCO Nr. auf einmal holen:
// Blätter in der App, Excel-Blätter, Bezeichnung und Zeichnung, Namen
export async function zusatzLaden(hocos, personenIds) {
  const db = alt.db;
  const leer = { data: [] };
  const sicher = (p) => alt.zeitlimit(p, 10000, "Einrichtblätter").then((r) => (r && !r.error ? r : leer), () => leer);
  const liste = [...hocos];
  const ids = [...personenIds].filter(Boolean);
  const [app, xls, teile, leute] = await Promise.all([
    liste.length ? sicher(db.from("einrichtblatt_app").select("hoco_nr,type_id,gut_am,geaendert_am").in("hoco_nr", liste)) : leer,
    liste.length ? sicher(db.from("hoco_type_data").select("hoco_nr,type_id,blatt_url").in("hoco_nr", liste)) : leer,
    liste.length ? sicher(db.from("hoco_parts").select("hoco_nr,bezeichnung,zeichnung_url").in("hoco_nr", liste)) : leer,
    ids.length ? sicher(db.from("profiles").select("id,full_name,email").in("id", ids)) : leer,
  ]);
  const blaetter = new Map();
  const holen = (k) => { if (!blaetter.has(k)) blaetter.set(k, {}); return blaetter.get(k); };
  for (const x of xls.data || []) if (x.blatt_url) holen(schl(x.hoco_nr, x.type_id)).excel = x.blatt_url;
  for (const b of app.data || []) holen(schl(b.hoco_nr, b.type_id)).app = b;
  const teil = new Map((teile.data || []).map((p) => [p.hoco_nr, p]));
  const person = new Map((leute.data || []).map((p) => [p.id, alt.personName(p, "")]));
  return { blaetter, teil, person };
}

export const istBestaetigt = (x) => !!(x && x.app && x.app.gut_am);

// Montag dieser Woche, 0 Uhr
function wochenAnfang() {
  const d = new Date(); d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}

// Die Zahlen oben. Ein Tipp springt zur Liste bzw. schaltet den Filter.
export function Zahlen({ letzte, lage, zusatz, nurOffen, setNurOffen }) {
  const stand = (x) => zusatz && zusatz.blaetter.get(schl(x.j.job_number, x.m.type_id));
  const offen = (letzte || []).filter((b) => !b.gut_am).length;
  const woche = (letzte || []).filter((b) => new Date(b.geaendert_am) >= wochenAnfang()).length;
  const laeuftOhne = zusatz ? lage.laeuft.filter((x) => !istBestaetigt(stand(x))).length : null;
  const baldOhne = zusatz ? lage.bald.filter((x) => !istBestaetigt(stand(x))).length : null;
  const zu = (sel) => { const el = document.querySelector(sel); if (el) el.scrollIntoView({ behavior: "smooth", block: "start" }); };
  const kachel = (wert, text, art, tu, name) => (
    <button className={"ri-zahl" + (art ? " ri-zahl--" + art : "")} data-richten-zahl={name} onClick={tu}>
      <b>{wert === null ? "…" : alt.zahlText(wert)}</b><span>{text}</span>
    </button>
  );
  return (
    <div className="ri-zahlen" data-richten-zahlen="">
      {kachel(offen, "bearbeitet, noch nicht bestätigt", offen ? "offen" : "gut", () => setNurOffen(!nurOffen), "offen")}
      {kachel(woche, "diese Woche bearbeitet", null, () => zu("[data-richten-letzte]"), "woche")}
      {kachel(laeuftOhne, "laufen ohne bestätigtes Blatt", laeuftOhne ? "warn" : "gut", () => zu("[data-richten-laeuft]"), "laeuft")}
      {kachel(baldOhne, "kommen bald ohne bestätigtes Blatt", baldOhne ? "offen" : "gut", () => zu("[data-richten-bald]"), "bald")}
    </div>
  );
}

function Stand({ x }) {
  if (x && x.app && x.app.gut_am) return <span className="ri-stand ri-stand--gut">In der App, bestätigt</span>;
  if (x && x.app) return <span className="ri-stand ri-stand--offen">In der App, noch nicht bestätigt</span>;
  if (x && x.excel) return <span className="ri-stand ri-stand--offen">Nur Excel</span>;
  return <span className="ri-stand ri-stand--fehlt">Kein Einrichtblatt</span>;
}

// Eine Zeile in „Läuft jetzt“ / „Kommt bald“
function LageZeile({ x, zusatz, typName, darf, bearbeiten, mitDatum }) {
  const h = x.j.job_number;
  const t = x.m.type_id;
  const b = zusatz ? zusatz.blaetter.get(schl(h, t)) : undefined;
  const teil = zusatz && zusatz.teil.get(h);
  const knopf = !darf ? "Ansehen" : b && b.app ? "Bearbeiten" : b && b.excel ? "Excel einlesen" : "Neu anlegen";
  return (
    <div className="ri-zeile ri-zeile--lage" data-richten-lage={h}>
      <Vorschau hoco={h} url={teil && teil.zeichnung_url} />
      <span className="ri-lage__wer">
        <b>{h}</b>
        <small>{[x.m.machine_number || x.m.name, typName(t), mitDatum && x.j.planned_from ? "ab " + alt.kurzDatum(String(x.j.planned_from).slice(0, 10)) : ""]
          .filter(Boolean).join(" · ")}</small>
        {teil && teil.bezeichnung && <small className="ri-bez">{teil.bezeichnung}</small>}
      </span>
      <span>{zusatz ? <Stand x={b} /> : <span className="ri-stand">…</span>}</span>
      <span className="ri-knopf">{(darf || (b && b.app)) &&
        <button className="knopf knopf--klein" data-richten-bearbeiten={h} onClick={() => bearbeiten(h, t)}>{knopf}</button>}</span>
    </div>
  );
}

// Höchstens so viele Zeilen, der Rest mit „Alle zeigen“
const KURZ = 8;
function Kurzliste({ liste, zeile, leer, name }) {
  const [alle, setAlle] = useState(false);
  const zeigen = alle ? liste : liste.slice(0, KURZ);
  return (
    <div className="ri-liste">
      {zeigen.map(zeile)}
      {!liste.length && <p className="ri-leer">{leer}</p>}
      {liste.length > KURZ && <button className="knopf knopf--klein ri-alle" data-richten-alle={name} onClick={() => setAlle(!alle)}>
        {alle ? "Weniger zeigen" : "Alle " + liste.length + " zeigen"}</button>}
    </div>
  );
}

// Läuft jetzt und Kommt bald nebeneinander (am Handy untereinander)
export function Lage({ lage, zusatz, typName, darf, bearbeiten, nurOffen, passt }) {
  const zeigen = (liste) => liste.filter((x) => passt(x.m.type_id)
    && (!nurOffen || !zusatz || !istBestaetigt(zusatz.blaetter.get(schl(x.j.job_number, x.m.type_id)))));
  const laeuft = zeigen(lage.laeuft);
  const bald = zeigen(lage.bald);
  return (
    <div className="ri-lage">
      <div className="karte ri-karte" data-richten-laeuft="">
        <h2>Läuft jetzt</h2>
        <Kurzliste liste={laeuft} name="laeuft"
          zeile={(x) => <LageZeile key={x.m.id} x={x} zusatz={zusatz} typName={typName} darf={darf} bearbeiten={bearbeiten} />}
          leer={nurOffen ? "Alles, was läuft, hat ein bestätigtes Blatt." : "Gerade läuft nichts."} />
      </div>
      <div className="karte ri-karte" data-richten-bald="">
        <h2>Kommt bald</h2>
        <Kurzliste liste={bald} name="bald"
          zeile={(x) => <LageZeile key={x.j.id} x={x} zusatz={zusatz} typName={typName} darf={darf} bearbeiten={bearbeiten} mitDatum />}
          leer={nurOffen ? "Alles, was bald kommt, hat ein bestätigtes Blatt." : "In den nächsten drei Wochen ist nichts geplant."} />
      </div>
    </div>
  );
}

// Kleines Bild der Zeichnung: erst wenn die Zeile sichtbar ist, höchstens
// zwei gleichzeitig, jedes Bild nur einmal je Sitzung. Ein Tipp öffnet
// die Zeichnung gross.
const bilder = new Map();
let laufend = 0;
const warten = [];
function weiter() {
  while (laufend < 2 && warten.length) {
    const auftrag = warten.shift();
    laufend++;
    auftrag().finally(() => { laufend--; weiter(); });
  }
}
function bildHolen(url) {
  if (!bilder.has(url)) {
    bilder.set(url, new Promise((gut, schlecht) => {
      warten.push(() => bildMachen(url).then(gut, schlecht));
      weiter();
    }).catch(() => null));
  }
  return bilder.get(url);
}
async function bildMachen(url) {
  if (!/\.pdf(\?|#|$)/i.test(url)) return url;
  const lib = await pdfjs();
  const doc = await lib.getDocument({ url }).promise;
  try {
    const seite = await doc.getPage(1);
    const v1 = seite.getViewport({ scale: 1 });
    const scale = 160 / Math.max(v1.width, v1.height);
    const v = seite.getViewport({ scale });
    const c = document.createElement("canvas");
    c.width = Math.ceil(v.width); c.height = Math.ceil(v.height);
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
    await seite.render({ canvasContext: ctx, viewport: v }).promise;
    return c.toDataURL("image/jpeg", .8);
  } finally { doc.destroy(); }
}

function Vorschau({ hoco, url }) {
  const ref = useRef(null);
  const [bild, setBild] = useState(undefined);
  useEffect(() => {
    if (!url || !ref.current) return undefined;
    let aus = false;
    const los = () => bildHolen(url).then((b) => { if (!aus) setBild(b); });
    if (typeof IntersectionObserver === "undefined") { los(); return () => { aus = true; }; }
    const io = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { io.disconnect(); los(); } }, { rootMargin: "200px" });
    io.observe(ref.current);
    return () => { aus = true; io.disconnect(); };
  }, [url]);
  if (!url) return <span className="ri-vorschau ri-vorschau--keine" data-richten-vorschau="" title="Keine Zeichnung" />;
  return (
    <button ref={ref} className="ri-vorschau hell-bleibt" data-richten-vorschau={hoco} title="Zeichnung ansehen"
      aria-label={"Zeichnung " + hoco + " ansehen"}
      onClick={() => dokZeigen({ art: "zeichnung", titel: "Zeichnung " + hoco, adresse: url, hoco })}>
      {bild ? <img src={bild} alt="" onError={() => setBild(null)} /> : <span>📄</span>}
    </button>
  );
}
export { Vorschau };
