// =================================================================
//  Server-Status (Einstellungen → Fehlerprotokoll), seit 1.1019.0
//  Wunsch Patrick 2. Dezember 2026: „dauerhaft bei Fehlermeldung in
//  Einstellungen … Meldungen bezüglich Server-Antwort, aber ohne KI,
//  einfach per Website-Check … so mässig Status“.
//
//  Eine Ampel je Teil: Datenbank, Anmeldung und Dateiablage auf LNX01
//  (über den Cloudflare-Tunnel api.hofertool.ch), Live-Abgleich und die
//  App-Seite auf GitHub Pages. Geprüft wird nur, solange der Reiter offen
//  ist (beim Öffnen und alle 30 Sekunden), mit je einer kleinen Anfrage.
//  Ausfälle im Alltag zählt `serverBeobachten` in app.js ohne eigene
//  Anfragen mit und schreibt sie als „Server“ ins Fehlerprotokoll.
// =================================================================
import { useEffect, useRef, useState } from "react";
import { alt } from "../bruecke.jsx";

const TAKT = 30000;
const LANGSAM = 1500; // ab so vielen Millisekunden gelb
const ZEITLIMIT = 10000;

async function messen(name, anfrage) {
  const start = performance.now();
  const ctrl = new AbortController();
  const uhr = setTimeout(() => ctrl.abort(), ZEITLIMIT);
  try {
    const r = await anfrage(ctrl.signal);
    const ms = Math.round(performance.now() - start);
    // 4xx heisst: der Server antwortet, lehnt aber die Probe ab (z. B.
    // abgelaufene Anmeldung). Das ist keine Störung des Servers, darum gelb.
    if (r.status >= 400 && r.status < 500) return { name, stufe: "gelb", ms, text: "antwortet, Probe abgelehnt (" + r.status + ")" };
    if (!r.ok) return { name, stufe: "rot", ms, text: "Fehler " + r.status };
    return { name, stufe: ms > LANGSAM ? "gelb" : "gruen", ms, text: ms > LANGSAM ? "langsam" : "in Ordnung" };
  } catch (f) {
    const ms = Math.round(performance.now() - start);
    return { name, stufe: "rot", ms: null,
      text: f && f.name === "AbortError" ? "keine Antwort nach " + ZEITLIMIT / 1000 + " s"
        : navigator.onLine === false ? "Gerät ohne Netz" : "nicht erreichbar" , dauer: ms };
  } finally { clearTimeout(uhr); }
}

async function allesPruefen() {
  const url = alt.SUPABASE_URL, key = alt.SUPABASE_KEY;
  let token = key;
  try { const s = await alt.sitzung(); if (s && s.access_token) token = s.access_token; } catch { /* ohne Sitzung */ }
  const kopf = { apikey: key, Authorization: "Bearer " + token };
  const stand = "stand=" + Date.now();
  const proben = await Promise.all([
    // Ohne „stand=…“: PostgREST liest jeden Zusatz als Filter auf eine
    // Spalte und antwortete mit 400 (1.1023.1, Bildschirmfoto Patrick).
    // Direkt mit fetch, nicht über den schonenden Abruf: der würde in
    // einer Pause sofort 503 melden, gemessen werden soll der Server.
    messen("Datenbank", (signal) => fetch(url + "/rest/v1/app_config?select=schluessel&limit=1",
      { headers: kopf, cache: "no-store", signal })),
    messen("Anmeldung", (signal) => fetch(url + "/auth/v1/health?" + stand, { headers: { apikey: key }, cache: "no-store", signal })),
    messen("Dateiablage", (signal) => fetch(url + "/storage/v1/status?" + stand, { headers: { apikey: key }, cache: "no-store", signal })),
    // HEAD geht am Offline-Helfer (sw.js) vorbei, sonst käme ohne Netz
    // die gemerkte Seite zurück und alles sähe gut aus.
    messen("App-Seite", (signal) => fetch("./index.html?" + stand, { method: "HEAD", cache: "no-store", signal })),
  ]);
  // Live-Abgleich: kein Abruf, nur der Zustand der offenen Verbindung
  let live = null;
  try { live = alt.db && alt.db.realtime ? alt.db.realtime.isConnected() : null; } catch { /* egal */ }
  proben.splice(3, 0, live === null
    ? { name: "Live-Abgleich", stufe: "grau", ms: null, text: "nicht in Gebrauch" }
    : { name: "Live-Abgleich", stufe: live ? "gruen" : "gelb", ms: null, text: live ? "verbunden" : "nicht verbunden, wird neu aufgebaut" });
  return proben;
}

const WORT = { gruen: "Alles in Ordnung", gelb: "Langsam oder eingeschränkt", rot: "Störung", grau: "Wird geprüft …" };

export default function ServerStatus() {
  const [proben, setProben] = useState(null);
  const [zeit, setZeit] = useState(null);
  const [laeuft, setLaeuft] = useState(false);
  const lebt = useRef(true);
  const vorher = useRef({});
  const pruefen = async () => {
    setLaeuft(true);
    const p = await allesPruefen();
    if (!lebt.current) return;
    setProben(p); setZeit(new Date()); setLaeuft(false);
    // Was hier rot wird, gehört auch ins Protokoll, aber nur beim Wechsel
    // auf rot, sonst käme bei einem Ausfall alle 30 Sekunden ein Eintrag
    p.filter((x) => x.stufe === "rot" && vorher.current[x.name] !== "rot")
      .forEach((x) => alt.fehlerMerken("Server", x.name + ": " + x.text, "Server-Status"));
    vorher.current = Object.fromEntries(p.map((x) => [x.name, x.stufe]));
  };
  useEffect(() => {
    lebt.current = true;
    pruefen();
    const t = setInterval(() => { if (!document.hidden) pruefen(); }, TAKT);
    return () => { lebt.current = false; clearInterval(t); };
  }, []);

  const gesamt = !proben ? "grau" : proben.some((x) => x.stufe === "rot") ? "rot"
    : proben.some((x) => x.stufe === "gelb") ? "gelb" : "gruen";
  const lage = alt.serverLage || {};
  const ms = (lage.msListe || []).slice().sort((a, b) => a - b);
  const mittel = ms.length ? ms[Math.floor(ms.length / 2)] : null;

  return (
    <section className="karte es-gruppe" id="server-status">
      <div className="es-gruppe__kopf">
        <div className="es-gruppe__titel">
          <h2>Server-Status</h2>
          <p className="es-gruppe__text">
            {zeit ? "Geprüft um " + zeit.toLocaleTimeString("de-CH") + ", alle 30 Sekunden neu" : "Wird geprüft …"}
          </p>
        </div>
        <div className="es-gruppe__aktionen">
          <button className="knopf knopf--klein" id="ss-pruefen" disabled={laeuft} onClick={pruefen}>
            {laeuft ? "Prüft …" : "Jetzt prüfen"}</button>
        </div>
      </div>
      <div className={"ss-gesamt ss--" + gesamt} data-stufe={gesamt}>
        <span className="ss-punkt" aria-hidden="true" />{WORT[gesamt]}
      </div>
      <ul className="ss-liste">
        {(proben || []).map((x) => (
          <li key={x.name} className={"ss-zeile ss--" + x.stufe} data-teil={x.name} data-stufe={x.stufe}>
            <span className="ss-punkt" aria-hidden="true" />
            <span className="ss-name">{x.name}</span>
            <span className="ss-text">{x.text}</span>
            <span className="ss-ms">{x.ms != null ? alt.zahlText(x.ms) + " ms" : ""}</span>
          </li>
        ))}
      </ul>
      <p className="klein gedaempft ss-alltag">
        Seit dem Start auf diesem Gerät: {alt.zahlText(lage.gut || 0)} Antworten
        {mittel != null && <>, meist in {alt.zahlText(mittel)} ms</>}, {alt.zahlText(lage.fehler || 0)} ohne Antwort oder mit Serverfehler
        {lage.letzterFehler && <>, zuletzt {new Date(lage.letzterFehler.zeit).toLocaleTimeString("de-CH")}: {lage.letzterFehler.text}</>}.
        Ausfälle stehen unten im Protokoll als „Server“.
      </p>
    </section>
  );
}
