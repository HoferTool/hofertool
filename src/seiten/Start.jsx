// =================================================================
//  STARTSEITE
//  Kopfkarte (Uhr, Logo, Wetter), Solaranlage, Gruss, dann die Teile,
//  die sich mit dem Betrieb ändern. Der laufende Abgleich kommt als
//  „auffrischen“ an: Jede Karte lädt still nach, und React tauscht
//  nur aus, was sich wirklich geändert hat. Uhr, Wetter und Solar-
//  anlage bleiben dabei stehen. Die Seite flackert nicht.
// =================================================================
import { useEffect, useRef, useState } from "react";
import { alt, useDaten } from "../bruecke.jsx";
import { Probleme, problemeLaden, EinkaufKurz, Bestellstand, BestellKurz, Geburtstage,
  geburtstageLaden, geburtstageAufbereiten } from "./start/Karten.jsx";
import { GeburtstagMitte, Konfetti } from "./start/Geburtstag.jsx";
import Notizen from "./start/Notizen.jsx";
import Materialausgabe from "./start/Materialausgabe.jsx";
import { Ziffern } from "../effekte/Ziffern.jsx";
import Durchfahrt from "./start/Durchfahrt.jsx";
import Batterien from "./start/Batterien.jsx";
import Jubilaeen from "./start/Jubilaeen.jsx";
import OhneWbg from "./start/OhneWbg.jsx";
import KalenderKarte from "./start/Kalender.jsx";
import Systemzustand from "./start/Systemzustand.jsx";
import NeuesTutorial from "./start/NeuesTutorial.jsx";
import Erklaervideos from "./start/Erklaervideos.jsx";
import InterneLinks from "./start/InterneLinks.jsx";
import Umfragen from "./start/Umfragen.jsx";
import { Children } from "react";
import { useAnordnung, AnpassenKnopf } from "./start/Anordnung.jsx";

// Karten in zwei Spalten, die unten bündig aufhören (seit 1.731.0, Wunsch
// Patrick 23. November 2026: „alle schön passen gleich gross und es soll je
// nach dem die Seiten wechseln, wenn es unten nicht ganz aufgeht“). Jede
// Karte steckt in einer Zelle eines Rasters mit 4 Punkte hohen Reihen; jede
// kommt der Reihe nach in die kürzere Spalte, die letzte Karte der kürzeren
// Spalte wird so viel höher, dass beide Spalten gleich lang sind. Die Karten
// bleiben dabei im selben Eltern-Element, React baut nichts neu.
const ZEILE = 4, LUECKE = 16;
function SpaltenFluss({ children }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let bild = 0;
    const ordnen = () => {
      // 1.1015.0: Karten mit data-ans-ende (leere Umfrage) kommen ans Ende
      // (Patrick 2. Dezember 2026: „wenn keine Umfrage da ist, nach unten
      // rutschen, wenn wieder eine gemacht wird, wieder rauf“)
      const ende = (z) => (z.querySelector("[data-ans-ende]") ? 1 : 0);
      const zellen = [...el.children].sort((a, b) => ende(a) - ende(b));
      const zwei = getComputedStyle(el).gridTemplateColumns.split(" ").length > 1;
      const hoehe = [0, 0], spalte = [[], []];
      for (const z of zellen) {
        const karte = z.querySelector(".karte") || z.firstElementChild;
        if (z.firstElementChild && z.firstElementChild !== karte) z.firstElementChild.style.minHeight = "";
        if (karte) karte.style.minHeight = "";
        const h = z.offsetHeight;
        if (!karte || !h) { z.style.gridColumn = ""; z.style.gridRow = ""; continue; }
        const sp = zwei && hoehe[1] < hoehe[0] ? 1 : 0;
        const reihen = Math.ceil((h + LUECKE) / ZEILE);
        // Feste Startreihe: sonst setzt das Raster jede Karte hinter die
        // vorige (auch in der anderen Spalte) und es entstehen Lücken
        z.style.gridColumn = zwei ? String(sp + 1) : "";
        z.style.gridRow = (hoehe[sp] / ZEILE + 1) + " / span " + reihen;
        hoehe[sp] += reihen * ZEILE;
        spalte[sp].push({ z, karte, h, reihen, start: hoehe[sp] - reihen * ZEILE, ende: ende(z) });
      }
      // Kürzere Spalte unten auffüllen. Gestreckt wird die letzte Karte,
      // die nicht ans Ende gehört (eine leere Umfrage bleibt klein und
      // rutscht nur um den Unterschied nach unten)
      if (zwei && spalte[0].length && spalte[1].length) {
        const kurz = hoehe[0] < hoehe[1] ? 0 : 1, diff = Math.abs(hoehe[0] - hoehe[1]);
        const liste = spalte[kurz];
        let i = liste.length - 1;
        while (i > 0 && liste[i].ende) i--;
        if (diff > 0) {
          const l = liste[i];
          l.karte.style.minHeight = (l.reihen * ZEILE - LUECKE + diff) + "px";
          l.z.style.gridRow = (l.start / ZEILE + 1) + " / span " + (l.reihen + diff / ZEILE);
          for (const n of liste.slice(i + 1)) n.z.style.gridRow = ((n.start + diff) / ZEILE + 1) + " / span " + n.reihen;
        }
      }
    };
    const spaeter = () => { cancelAnimationFrame(bild); bild = requestAnimationFrame(ordnen); };
    const ro = new ResizeObserver(spaeter);
    const gesehen = new WeakSet();
    const beobachten = () => [el, ...el.children].forEach((z) => { if (!gesehen.has(z)) { gesehen.add(z); ro.observe(z); } });
    const mo = new MutationObserver(() => { beobachten(); spaeter(); });
    beobachten();
    mo.observe(el, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["data-ans-ende"] });
    ordnen();
    return () => { cancelAnimationFrame(bild); ro.disconnect(); mo.disconnect(); };
  }, []);
  return (
    <div className="sn2-spalten" ref={ref}>
      {/* Feste Schlüssel je Karte: beim Umordnen (Startseite anpassen)
          wandert die Karte mit, statt neu zu laden */}
      {Children.map(children, (k, i) => k ? <div className="sn2-zelle" key={k.key != null ? k.key : i} data-karte={k.key != null ? String(k.key).replace(/^\.\$/, "") : undefined}>{k}</div> : null)}
    </div>
  );
}

// Externe und Dienst fragen gar nicht erst nach Problemen
const keineProbleme = async () => [];

export default function Start({ auffrischen, module }) {
  const profil = alt.profil;
  const name = (profil && (profil.full_name || profil.email.split("@")[0])) || "";
  // Einmal laden, für die Karte unten und für das Band oben
  const geb = useDaten(geburtstageLaden, [auffrischen]);
  const kinder = geburtstageAufbereiten(geb.daten).filter((m) => m.tage === 0);
  const fest = kinder.length > 0;
  // Statt der Vorbereitung steht hier immer die Problemkarte (Wunsch
  // 4. Oktober 2026), meistens mit „Keine Probleme gemeldet“. Seit
  // 1.111.0 nur noch für Admins (Wunsch Patrick 20. Oktober 2026), alle
  // anderen sehen die Probleme weiter auf der Planwand am Balken.
  // Seit 1.445.0 wieder für alle ausser Externen und Dienst, gefiltert nach
  // dem eigenen Maschinentyp (Wunsch Patrick 7. November 2026)
  const admin = alt.istAdmin();
  const r = alt.meineRolle();
  const probSehen = r !== "extern" && r !== "dienst";
  const prob = useDaten(probSehen ? problemeLaden : keineProbleme, [auffrischen, probSehen]);
  // Neuer Look (nur mit Vermerk neuerLook, seit 1.716.0, Wunsch Patrick
  // 23. November 2026): oben Gruss mit Uhr und Wetter in der Ecke statt
  // des blauen Bands mit Logo, darunter Solaranlage und Bestellungen
  // nebeneinander, dann zwei Spalten: links die Probleme, rechts Kalender,
  // Heute noch offen und Materialausgabe Extern
  const kopflos = document.documentElement.classList.contains("ohne-kopf");
  // Reihenfolge und ausgeblendete Bereiche je Person (seit 1.1202.0)
  const anordnung = useAnordnung();
  const an = (k) => !anordnung.aus.has(k);
  if (!module && document.documentElement.classList.contains("neues-menue")) {
    // Karten nach Schlüssel; die Reihenfolge kommt aus „Startseite anpassen“
    // (Standard wie bisher, siehe KARTEN in start/Anordnung.jsx)
    const karte = {
      umfragen: () => <Umfragen key="umfragen" auffrischen={auffrischen} />,
      kalender: () => <KalenderKarte key="kalender" auffrischen={auffrischen} />,
      bestellungen: () => <BestellKurz key="bestellungen" auffrischen={auffrischen} />,
      probleme: () => probSehen ? <Probleme key="probleme" liste={prob.daten} fehler={prob.fehler} neu={prob.neu} /> : null,
      material: () => <Materialausgabe key="material" auffrischen={auffrischen} />,
      geburtstage: () => !kopflos ? <Geburtstage key="geburtstage" leute={geb.daten} fehler={geb.fehler} /> : null,
      ohnewbg: () => <OhneWbg key="ohnewbg" auffrischen={auffrischen} />,
      batterien: () => <Batterien key="batterien" auffrischen={auffrischen} />,
      jubilaeen: () => <Jubilaeen key="jubilaeen" auffrischen={auffrischen} />,
      notizen: () => <Notizen key="notizen" auffrischen={auffrischen} />,
      einkauf: () => <EinkaufKurz key="einkauf" auffrischen={auffrischen} />,
    };
    return (
      <div className="sn2">
        {/* Seit 1.763.0 wieder das blaue Band wie früher, mit Kopfzeile
            (Wunsch Patrick 24. November 2026), Karten darunter wie bisher */}
        {/* 1.778.0: Band und Solaranlage wieder zusammen wie im alten Look,
            am Geburtstag das Fest im Band (Patrick 24. November 2026: „Solar
            wie früher, mit dem oberen Balken zusammen“); kein Kommen / Gehen
            mehr, das geht nur noch über HOFERTIME */}
        {!kopflos && <>
          {an("band") && <section className={"kopfkarte" + (fest ? " kopfkarte--geburtstag" : "")}>
            {fest ? <Konfetti /> : <Durchfahrt />}
            <Uhr />
            {fest
              ? <GeburtstagMitte kinder={kinder} />
              : <img className="kopfkarte__logo" src={alt.LOGO_WEISS} alt="Hofer + Co." />}
            <Wetter />
          </section>}
          {an("solar") && <Solaranlage />}
          <div className="sn2-gruss">
            {an("gruss") && <p className="gruss">{alt.begruessung()}{name ? ", " + name : ""}</p>}
            <AnpassenKnopf />
          </div>
        </>}
        {kopflos && <>
          <div className="sn2-kopf">
            <div className="sn2-links">
              <p className="gruss">{alt.begruessung()}{name ? ", " + name : ""}</p>
            </div>
            <div className="sn2-ecke"><Uhr /><Wetter /></div>
          </div>
          <div className="sn2-oben">
            <Solaranlage />
            {fest
              ? <section className="kopfkarte kopfkarte--geburtstag sn2-fest" id="db-geburtstage"><Konfetti /><GeburtstagMitte kinder={kinder} /></section>
              : <Geburtstage leute={geb.daten} fehler={geb.fehler} />}
          </div>
        </>}
        {admin && <Systemzustand auffrischen={auffrischen} />}
        <Erklaervideos />
        <NeuesTutorial />
        {/* 1.723.0: alle Karten in einem Fluss mit zwei Spalten, die der
            Browser gleich hoch verteilt (Patrick 23. November 2026: „schön
            aufteilen“), statt fester linker und rechter Spalte */}
        {/* 1.779.0: Umfrage und Kalender stehen zuerst im Fluss der zwei
            Spalten, so füllen die anderen Karten den Platz neben der hohen
            Umfrage (Patrick 24. November 2026: „soll immer auffüllen, so gut
            wie möglich“); vorher stand neben ihr nur der kurze Kalender */}
        {/* 1.1028.0: „Heute noch offen“ ist jetzt der rote Balken links oben (Patrick 3. Dezember 2026) */}
        <SpaltenFluss>
          {anordnung.reihe.filter(an).map((k) => karte[k] ? karte[k]() : null)}
        </SpaltenFluss>
      </div>
    );
  }
  return (
    <>
      <section className={"kopfkarte" + (fest ? " kopfkarte--geburtstag" : "")}>
        {fest ? <Konfetti /> : <Durchfahrt />}
        <Uhr />
        {fest
          ? <GeburtstagMitte kinder={kinder} />
          : <img className="kopfkarte__logo" src={alt.LOGO_WEISS} alt="Hofer + Co." />}
        <Wetter />
      </section>
      {/* Mit Modulen (Vorschau #/startneu, seit 1.670.0) stehen Gruss und
          Module gleich unter dem Kopf, die Solaranlage danach */}
      {!module && <Solaranlage />}
      {/* Umfragen mit Abstimmen per Name (Wunsch Patrick 17. November 2026),
          seit 1.758.0 direkt nach der Solaranlage (Wunsch Patrick 24. November 2026) */}
      {/* Seit 1.768.0 am PC Umfrage und Kalender nebeneinander, die Umfrage
          kompakter (Wunsch Patrick 24. November 2026: „nicht so viel Platz,
          dass daneben noch was anderes stehen kann“); fehlt eine, nimmt die
          andere die ganze Breite */}
      {!module && <div className="start-paar">
        <Umfragen auffrischen={auffrischen} />
        <KalenderKarte auffrischen={auffrischen} />
      </div>}
      <p className="gruss">{alt.begruessung()}{name ? ", " + name : ""}</p>
      {module}
      {module && <h2 className="sm-heute">Heute</h2>}
      {/* Sicherung, Pool-Rechner, Drucker, Solar: nur wenn etwas nicht
          stimmt, nur Admins (Wunsch Patrick 3. November 2026) */}
      {admin && <Systemzustand auffrischen={auffrischen} />}
      {/* Meldung: PCs auf die neuen internen Links umstellen (Wunsch Patrick 15. Dezember 2026) */}
      <InterneLinks />
      {/* Hinweis aufs neue HOFERCAM-Tutorial (Wunsch Patrick 17. November 2026) */}
      <Erklaervideos />
        <NeuesTutorial />
      {probSehen && <Probleme liste={prob.daten} fehler={prob.fehler} neu={prob.neu} />}
      {/* Termine der nächsten zwei Wochen, statt des Reiters Kalender
          (Wunsch Patrick 30. Oktober 2026) */}
      {module && <KalenderKarte auffrischen={auffrischen} />}
      {/* Dienstjubiläen alle 5 Jahre, nur Admins (Wunsch Patrick 18. November 2026) */}
      <Jubilaeen auffrischen={auffrischen} />
      {/* „Heute noch offen“ seit 1.1028.0 als roter Balken links oben
          unter Pad Mode (src/huelle/StueckzahlMahnung.jsx) */}
      {/* Laufende Aufträge ohne WBG (Wunsch Patrick 28. Oktober 2026) */}
      <OhneWbg auffrischen={auffrischen} />
      {/* Fällige Backup-Batterien für alle (Wunsch Patrick 21. Oktober 2026) */}
      <Batterien auffrischen={auffrischen} />
      {/* Reihenfolge nach Wunsch 4. Oktober 2026: Probleme, Bestellungen,
          Notizen, Einkaufsliste, am Schluss die Geburtstage. Über den
          Notizen die Materialausgabe Extern (Wunsch 8. Oktober 2026). */}
      <Bestellstand auffrischen={auffrischen} />
      <Materialausgabe auffrischen={auffrischen} />
      <Notizen auffrischen={auffrischen} />
      <EinkaufKurz auffrischen={auffrischen} />
      <Geburtstage leute={geb.daten} fehler={geb.fehler} />
      {module && <Solaranlage />}
      {module && <Umfragen auffrischen={auffrischen} />}
    </>
  );
}

// Uhr, Wetter und Solaranlage stehen auch oben auf dem Infoboard;
// dort ohne die ids, die die Startseite darunter schon trägt
export function Uhr({ ohneId }) {
  const [jetzt, setJetzt] = useState(() => new Date());
  useEffect(() => {
    const takt = setInterval(() => setJetzt(new Date()), 20000);
    return () => clearInterval(takt);
  }, []);
  const p = (n) => String(n).padStart(2, "0");
  return (
    <div className="kopfkarte__zeit">
      <div className="uhr" id={ohneId ? undefined : "uhr"}><Ziffern text={p(jetzt.getHours()) + ":" + p(jetzt.getMinutes())} /></div>
      <div className="kopfkarte__datum" id={ohneId ? undefined : "datum"}>{jetzt.toLocaleDateString("de-CH",
        { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</div>
    </div>
  );
}

export function Wetter({ ohneId }) {
  const [wetter, setWetter] = useState(null);   // null = lädt, false = nicht verfügbar
  useEffect(() => {
    let gueltig = true;
    alt.holeWetter().then((w) => gueltig && setWetter(w), () => gueltig && setWetter(false));
    return () => { gueltig = false; };
  }, []);

  const fei = alt.naechsterFeiertag();
  const feiText = fei
    ? (fei.tage === 0 ? "Heute ist " + fei.name
      : fei.tage === 1 ? "Morgen ist " + fei.name
      : fei.name + " in " + fei.tage + " Tagen")
    : "";
  const feiertag = feiText && <div className="wetter__feiertag">{feiText}</div>;

  return (
    <div className="kopfkarte__wetter" id={ohneId ? undefined : "wetter"}>
      {wetter === null && <span className="klein">Wetter wird geladen …</span>}
      {wetter === false && <><span className="klein">Wetter nicht verfügbar</span>{feiertag}</>}
      {wetter && <>
        <div className="wetter__grad">{wetter.temperatur}°</div>
        <div className="wetter__text">{wetter.text}</div>
        <div className="wetter__rand">{alt.ORT.name} · {wetter.tief}° bis {wetter.hoch}°</div>
        {feiertag}
      </>}
    </div>
  );
}

// Die Kachel der Solaranlage zeichnet noch das alte Programm. Die
// Werte ändern sich laufend, darum jede Minute neu, ausser während
// ein Fenster offen ist. Stört den Rest nicht, wenn es sie nicht gibt.
export function Solaranlage({ ohneId }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    const zeigen = () => alt.solarKachel(el).catch((f) => {
      el.innerHTML = '<section class="karte"><h2>Solaranlage</h2>'
        + '<p class="hinweis">' + alt.esc(alt.fehlertext(f)) + '</p></section>';
    });
    zeigen();
    const takt = setInterval(() => {
      if (document.querySelector(".dialog-huelle")) return;
      zeigen();
    }, 60000);
    return () => clearInterval(takt);
  }, []);
  // Auf der Startseite öffnet ein Tipp das Fenster mit mehr Infos (seit
  // 1.747.0); Infoboard und Empfang (ohneId) bleiben reine Anzeige. Die
  // Knöpfe Tag / Woche / Monat in der Karte schalten weiter nur um.
  const antippen = ohneId ? undefined : (e) => {
    if (e.target.closest("button, a, [data-solspanne]")) return;
    import("./start/SolarFenster.jsx").then((m) => m.solarFensterOeffnen());
  };
  return <div id={ohneId ? undefined : "db-solar"} className="kopfkarte__solar" ref={ref}
    onClick={antippen} title={ohneId ? undefined : "Antippen für mehr Infos"} />;
}
