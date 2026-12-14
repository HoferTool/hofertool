// =================================================================
//  WICHTELN IM PAUSENRAUM (seit 1.1229.0, Wunsch Patrick 14. Dezember 2026)
//
//  „jeder bringt sein Geschenk am Freitag mit, stellt es vor dem Eingang
//  zum Wintergarten auf den Tisch, zieht dort eine Zahl und klebt sie
//  drauf … alle mit HOFERTIME-Konto aufs Drehrad, der Reihe nach drehen
//  … man soll nicht sehen, auf wen es landet, kurz vorher etwa die
//  nächsten drei Namen, dann eine coole Animation, immer anders,
//  weihnachtlich, mit Spänen und Hühnern, witzig, dann Name und
//  ‚geh Geschenk Nr. … holen‘ … mit Ton … Knopf mit PIN 2027“
//
//  Ablauf: Knopf 🎁 in der Mitte der Pausenraum-Anzeige (nur im Dezember)
//  → PIN → Rad mit allen Vornamen (Funktion wichtel_namen aus
//  sql/wichteln.sql) → „Drehen“: das Rad dreht rund 9 Sekunden; kurz vor
//  dem Halt verschwindet das ganze Rad (seit 1.1229.1 schon 5.5 Sekunden
//  vorher, Patrick: „die ganze Fläche verschwinden und viel früher“; vorher
//  nur eine Wolke über dem Zeiger), man sieht nur noch
//  die Namen daneben → eine von sechs Animationen (nie zweimal dieselbe
//  hintereinander) → Name gross mit „Geh Geschenk Nr. X holen“. Die
//  Geschenknummer ist zufällig aus den noch freien Nummern. Gezogenes
//  merkt sich das Gerät (localStorage), damit ein Neuladen nichts verliert.
//
//  Die PIN steht nicht im Klartext im Code (das Repository ist öffentlich),
//  nur ihr SHA-256 mit Vorsilbe. Sie schützt nur vor Neugierigen am
//  Bildschirm, nichts Geheimes dahinter.
// =================================================================
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { alt } from "../bruecke.jsx";
import { weissesHuhn, ZUSATZ } from "./feste.js";

const PIN_HASH = "b8739f900a741ebca01187e787aec7fac381d2ac6d490cad3a86a591413c28d3";
const SPEICHER = "hofer.wichteln";
const TON = "hofer.wichteln.ton";
// Seit 1.1233.0 kürzer (Patrick: „bis ein Name kommt, ist etwas zu lange“)
const DREH_MS = 7000;
// So lange vor dem Halt kommt die Wolke über den Zeiger
const WOLKE_VOR_MS = 4200;
const TROMMEL_MS = 1800;
// Animationen langsamer abspielen (Patrick 14. Dezember 2026: „zu schnell zum Sehen“)
const LANGSAM = 1.3;
const FARBEN = ["#c8102e", "#0f7a3d", "#d4a017", "#1d4f91", "#9b1b30", "#13643a", "#b8860b", "#2a6fdb"];

async function pinRichtig(pin) {
  try {
    const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("hofer-wichteln:" + pin));
    return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("") === PIN_HASH;
  } catch (e) { return false; }
}

const zufall = (a, b) => a + Math.random() * (b - a);
function zufallGanz(n) {
  try { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; }
  catch (e) { return Math.floor(Math.random() * n); }
}
const wahl = (liste) => liste[Math.floor(Math.random() * liste.length)];

function standLesen() {
  try {
    const s = JSON.parse(localStorage.getItem(SPEICHER) || "null");
    if (s && Array.isArray(s.gezogen)) return { gezogen: s.gezogen, weg: s.weg || [], geschenke: s.geschenke || 0 };
  } catch (e) { /* kaputt: neu */ }
  return { gezogen: [], weg: [], geschenke: 0 };
}

// =================================================================
//  TON: alles mit WebAudio erzeugt, keine Dateien
// =================================================================
function tonWerk() {
  let ctx = null;
  let an = localStorage.getItem(TON) !== "aus";
  const c = () => {
    if (!an) return null;
    try {
      if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === "suspended") ctx.resume();
    } catch (e) { return null; }
    return ctx;
  };
  const ton = (frq, start, dauer, { art = "sine", laut = 0.2, bis = null } = {}) => {
    const a = c(); if (!a) return;
    const t = a.currentTime + start;
    const o = a.createOscillator(); const g = a.createGain();
    o.type = art; o.frequency.setValueAtTime(frq, t);
    if (bis) o.frequency.exponentialRampToValueAtTime(bis, t + dauer);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(laut, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dauer);
    o.connect(g); g.connect(a.destination);
    o.start(t); o.stop(t + dauer + 0.05);
  };
  const rauschen = (start, dauer, { laut = 0.2, tief = 800, hoch = null, zittern = 0 } = {}) => {
    const a = c(); if (!a) return;
    const t = a.currentTime + start;
    const n = Math.max(1, Math.floor(a.sampleRate * dauer));
    const puf = a.createBuffer(1, n, a.sampleRate); const d = puf.getChannelData(0);
    for (let i = 0; i < n; i++) {
      const z = zittern ? 0.55 + 0.45 * Math.sin(i / a.sampleRate * Math.PI * 2 * zittern) : 1;
      d[i] = (Math.random() * 2 - 1) * z;
    }
    const q = a.createBufferSource(); q.buffer = puf;
    const f = a.createBiquadFilter(); f.type = "bandpass"; f.frequency.setValueAtTime(tief, t);
    if (hoch) f.frequency.exponentialRampToValueAtTime(hoch, t + dauer);
    const g = a.createGain();
    g.gain.setValueAtTime(laut, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dauer);
    q.connect(f); f.connect(g); g.connect(a.destination); q.start(t);
  };
  const glocke = (frq, start, laut = 0.16) => {
    ton(frq, start, 1.4, { laut }); ton(frq * 2.01, start, 0.8, { laut: laut * 0.45 }); ton(frq * 3.02, start, 0.4, { laut: laut * 0.2 });
  };
  return {
    get an() { return an; },
    umschalten() { an = !an; localStorage.setItem(TON, an ? "an" : "aus"); return an; },
    weck() { c(); },
    tick() { ton(1800, 0, 0.03, { art: "square", laut: 0.05 }); },
    trommel(d = 1.6) { rauschen(0, d, { laut: 0.18, tief: 180, zittern: 22 }); },
    whoosh(s = 0) { rauschen(s, 0.6, { laut: 0.25, tief: 300, hoch: 3000 }); },
    pop(s = 0) { ton(600, s, 0.12, { art: "triangle", laut: 0.3, bis: 90 }); rauschen(s, 0.12, { laut: 0.2, tief: 2000 }); },
    knall(s = 0) { rauschen(s, 0.5, { laut: 0.45, tief: 400, hoch: 120 }); ton(140, s, 0.4, { laut: 0.35, bis: 40 }); },
    gackern(s = 0, mal = 4) {
      for (let i = 0; i < mal; i++) {
        const t = s + i * zufall(0.11, 0.17), f = zufall(520, 760);
        ton(f, t, 0.09, { art: "sawtooth", laut: 0.07, bis: f * 1.5 });
      }
      ton(700, s + mal * 0.15, 0.32, { art: "sawtooth", laut: 0.08, bis: 1150 });
    },
    brummen(s = 0, d = 2.5) { ton(70, s, d, { art: "sawtooth", laut: 0.08, bis: 160 }); rauschen(s, d, { laut: 0.06, tief: 1500 }); },
    knurren(s = 0) { ton(90, s, 0.9, { art: "sawtooth", laut: 0.14, bis: 55 }); },
    // Eigene kleine Glockenfolge, kein bekanntes Lied
    glocken(s = 0) {
      [784, 988, 1175, 988, 1319, 1175, 1568].forEach((f, i) => glocke(f, s + i * 0.16, 0.11));
    },
    fanfare(s = 0) {
      [[523, 0], [659, 0.14], [784, 0.28], [1047, 0.46]].forEach(([f, t]) => {
        ton(f, s + t, 0.5, { art: "triangle", laut: 0.16 }); ton(f * 2, s + t, 0.3, { laut: 0.05 });
      });
      [1047, 1319, 1568].forEach((f) => glocke(f, s + 0.46, 0.08));
    },
  };
}

// =================================================================
//  ZEICHNEN AUF DER LEINWAND (Animationen)
// =================================================================
const SPAN_FARBEN = ["#d7dde5", "#f0c75e", "#c8874b", "#9fb3c8", "#ffffff", "#e8a23a"];

// Ein Fliessspan: eine kleine Spirale in Metallfarbe
function span(g, x, y, r, w, farbe) {
  g.save(); g.translate(x, y); g.rotate(w);
  g.strokeStyle = farbe; g.lineWidth = Math.max(1.5, r * 0.22); g.lineCap = "round";
  g.beginPath();
  for (let i = 0; i <= 26; i++) {
    const a = i * 0.42, rr = r * (0.25 + i / 26);
    const px = Math.cos(a) * rr, py = Math.sin(a) * rr * 0.55 + i * r * 0.04;
    i ? g.lineTo(px, py) : g.moveTo(px, py);
  }
  g.stroke(); g.restore();
}

function schneeflocke(g, x, y, r, w) {
  g.save(); g.translate(x, y); g.rotate(w);
  g.strokeStyle = "rgba(255,255,255,.9)"; g.lineWidth = Math.max(1, r * 0.18); g.lineCap = "round";
  for (let i = 0; i < 3; i++) { g.rotate(Math.PI / 3); g.beginPath(); g.moveTo(-r, 0); g.lineTo(r, 0); g.stroke(); }
  g.restore();
}

function stern(g, x, y, r, farbe) {
  g.save(); g.translate(x, y); g.fillStyle = farbe; g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r;
    g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  g.closePath(); g.fill(); g.restore();
}

function emoji(g, z, x, y, gr, w = 0) {
  g.save(); g.translate(x, y); g.rotate(w);
  g.font = `${gr}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
  g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(z, 0, 0); g.restore();
}

// Das Spänemonster aus den Spielen: ein Knäuel aus Spänen mit Augen
function monster(g, x, y, r, t, wut = 0) {
  g.save(); g.translate(x, y);
  const rnd = (i) => Math.sin(i * 12.9898) * 43758.5453 % 1;
  g.lineWidth = Math.max(2, r * 0.05); g.lineCap = "round";
  for (let k = 0; k < 14; k++) {
    g.strokeStyle = ["#8c96a3", "#b5bec9", "#6b7480", "#c9a24a"][k % 4];
    g.beginPath();
    for (let i = 0; i <= 30; i++) {
      const a = i * 0.5 + k * 1.7 + t * (k % 2 ? 1.2 : -1);
      const rr = r * (0.55 + 0.4 * Math.abs(rnd(k * 31 + i)));
      const px = Math.cos(a) * rr, py = Math.sin(a * 1.1) * rr;
      i ? g.lineTo(px, py) : g.moveTo(px, py);
    }
    g.stroke();
  }
  for (const s of [-1, 1]) {
    g.fillStyle = "#fff"; g.beginPath(); g.ellipse(s * r * 0.28, -r * 0.15, r * 0.17, r * 0.2, 0, 0, 7); g.fill();
    g.fillStyle = wut ? "#d00" : "#111"; g.beginPath(); g.arc(s * r * 0.25, -r * 0.1, r * 0.08, 0, 7); g.fill();
    g.strokeStyle = "#222"; g.lineWidth = r * 0.06; g.beginPath();
    g.moveTo(s * r * 0.45, -r * 0.42); g.lineTo(s * r * 0.12, -r * 0.3); g.stroke();
  }
  g.fillStyle = "#300"; g.beginPath(); g.ellipse(0, r * 0.3, r * 0.3, r * 0.12 + wut * r * 0.06, 0, 0, Math.PI); g.fill();
  g.fillStyle = "#fff";
  for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(i * r * 0.1 - r * 0.04, r * 0.3); g.lineTo(i * r * 0.1, r * 0.4); g.lineTo(i * r * 0.1 + r * 0.04, r * 0.3); g.fill(); }
  g.restore();
}

// Teilchen, die fliegen und fallen
function teilchenWelt() {
  const liste = [];
  return {
    liste,
    dazu(p) { liste.push({ vx: 0, vy: 0, w: 0, vw: 0, schwer: 600, leben: 3, alter: 0, ...p }); },
    explosion(x, y, n, u, arten) {
      for (let i = 0; i < n; i++) {
        const a = zufall(0, Math.PI * 2), v = zufall(250, 1100) * u;
        this.dazu({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 300 * u, art: wahl(arten), r: zufall(10, 26) * u,
          farbe: wahl(arten[0] === "konfetti" ? FARBEN : SPAN_FARBEN), vw: zufall(-8, 8), schwer: 900 * u, leben: zufall(2.2, 3.6) });
      }
    },
    schritt(dt) {
      for (const p of liste) { p.alter += dt; p.vy += p.schwer * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.w += p.vw * dt; p.vx *= 0.995; }
      for (let i = liste.length - 1; i >= 0; i--) if (liste[i].alter > liste[i].leben) liste.splice(i, 1);
    },
    zeichnen(g) {
      for (const p of liste) {
        g.globalAlpha = Math.max(0, Math.min(1, (p.leben - p.alter) * 2));
        if (p.art === "span") span(g, p.x, p.y, p.r, p.w, p.farbe);
        else if (p.art === "stern") stern(g, p.x, p.y, p.r, p.farbe === "#ffffff" ? "#ffe27a" : p.farbe);
        else if (p.art === "schnee") schneeflocke(g, p.x, p.y, p.r * 0.7, p.w);
        else if (p.art === "konfetti") { g.save(); g.translate(p.x, p.y); g.rotate(p.w); g.fillStyle = p.farbe; g.fillRect(-p.r * 0.3, -p.r * 0.5, p.r * 0.6, p.r); g.restore(); }
        else emoji(g, p.art, p.x, p.y, p.r * 2, p.w);
      }
      g.globalAlpha = 1;
    },
  };
}

// Leise fallender Schnee im Hintergrund jeder Animation
function schneeFeld(n) {
  return Array.from({ length: n }, () => ({ x: Math.random(), y: Math.random(), r: zufall(3, 9), v: zufall(0.04, 0.14), w: zufall(0, 6) }));
}
function schneeZeichnen(g, feld, W, H, t, u) {
  for (const s of feld) {
    const y = ((s.y + t * s.v) % 1.1) * H - 20, x = (s.x + Math.sin(t + s.w) * 0.01) * W;
    schneeflocke(g, x, y, s.r * u, s.w + t * 0.5);
  }
}

// Jede Animation: dauer in Sekunden, start(hilfen) gibt einen Zeichner
// (g, t, dt) zurück. Ton über hilfen.ton zu festen Zeitpunkten.
const ANIMATIONEN = [
  {
    id: "schlitten", titel: "Der Hühnerschlitten",
    dauer: 5,
    start({ W, H, u, ton, huhn, welt }) {
      ton.glocken(0); ton.gackern(0.6, 5); ton.whoosh(0.2);
      const feld = schneeFeld(90); let geplatzt = false, fallen = null;
      return (g, t, dt) => {
        g.fillStyle = "#08152b"; g.fillRect(0, 0, W, H);
        g.fillStyle = "#f7f3e8"; g.beginPath(); g.arc(W * 0.82, H * 0.2, 90 * u, 0, 7); g.fill();
        schneeZeichnen(g, feld, W, H, t, u);
        const sx = -500 * u + t * (W + 1000 * u) / 2.6, sy = H * 0.32 + Math.sin(t * 3) * 40 * u;
        if (t < 2.8) {
          for (let i = 0; i < 3; i++) {
            const hx = sx + (260 + i * 170) * u, hy = sy - 20 * u + Math.sin(t * 14 + i) * 14 * u;
            g.drawImage(huhn, hx - 75 * u, hy - 60 * u, 150 * u, 121 * u);
            g.strokeStyle = "#c9a24a"; g.lineWidth = 3 * u; g.beginPath(); g.moveTo(sx + 90 * u, sy); g.lineTo(hx - 30 * u, hy + 20 * u); g.stroke();
          }
          emoji(g, "🛷", sx, sy + 20 * u, 170 * u);
          if (!fallen) emoji(g, "🎁", sx - 10 * u, sy - 40 * u, 90 * u);
        }
        if (!fallen && sx > W * 0.45) fallen = { x: sx, y: sy - 40 * u, t };
        if (fallen && !geplatzt) {
          const k = t - fallen.t, ziel = H * 0.6;
          const y = Math.min(ziel, fallen.y + 900 * u * k * k);
          const x = fallen.x + (W / 2 - fallen.x) * Math.min(1, k * 1.2);
          const wack = y >= ziel ? Math.sin(t * 40) * 0.15 : 0;
          emoji(g, "🎁", x, y, (90 + Math.min(1, k) * 130) * u, wack);
          if (k > 2) { geplatzt = true; ton.knall(); ton.fanfare(0.2); welt.explosion(x, y, 120, u, ["span", "span", "stern", "konfetti"]); }
        }
        welt.schritt(dt); welt.zeichnen(g);
      };
    },
  },
  {
    id: "drehbank", titel: "Präzision ±0.01",
    dauer: 5,
    start({ W, H, u, ton, welt }) {
      ton.brummen(0, 3.2); ton.fanfare(3.3);
      let fertig = false;
      return (g, t, dt) => {
        g.fillStyle = "#0b1220"; g.fillRect(0, 0, W, H);
        const cx = W / 2, cy = H * 0.45, lang = Math.min(W * 0.7, 1100 * u), dick = 120 * u;
        if (!fertig) {
          // Spannfutter links, Stange dreht (wandernde Streifen)
          g.fillStyle = "#3a4656"; g.fillRect(cx - lang / 2 - 140 * u, cy - 130 * u, 140 * u, 260 * u);
          const verlauf = g.createLinearGradient(0, cy - dick / 2, 0, cy + dick / 2);
          verlauf.addColorStop(0, "#5e6b7a"); verlauf.addColorStop(0.35, "#e9eef3"); verlauf.addColorStop(1, "#4a5562");
          g.fillStyle = verlauf; g.fillRect(cx - lang / 2, cy - dick / 2, lang, dick);
          g.strokeStyle = "rgba(0,0,0,.18)"; g.lineWidth = 6 * u;
          for (let i = 0; i < 30; i++) {
            const x = cx - lang / 2 + ((i * 40 * u + t * 900 * u) % lang);
            g.beginPath(); g.moveTo(x, cy - dick / 2); g.lineTo(x + 20 * u, cy + dick / 2); g.stroke();
          }
          // Drehmeissel fährt heran und nach links
          const ein = Math.min(1, t / 0.8), fx = cx + lang / 2 - 60 * u - Math.max(0, t - 0.8) * lang * 0.32;
          const fy = cy + dick / 2 + 220 * u * (1 - ein);
          g.fillStyle = "#d4a017"; g.beginPath(); g.moveTo(fx, fy); g.lineTo(fx - 40 * u, fy + 140 * u); g.lineTo(fx + 40 * u, fy + 140 * u); g.fill();
          if (ein >= 1) {
            for (let i = 0; i < 3; i++) {
              welt.dazu({ x: fx, y: fy, vx: zufall(-500, 500) * u, vy: zufall(-900, -300) * u, art: "span", r: zufall(10, 22) * u,
                farbe: wahl(SPAN_FARBEN), vw: zufall(-10, 10), schwer: 1400 * u, leben: 1.6 });
            }
            if (Math.random() < 0.5) welt.dazu({ x: fx, y: fy, vx: zufall(-700, 700) * u, vy: zufall(-700, -100) * u, art: "stern", r: 6 * u, farbe: "#ffcf4a", schwer: 800 * u, leben: 0.5 });
          }
          g.fillStyle = "#fff"; g.font = `700 ${46 * u}px system-ui,sans-serif`; g.textAlign = "center";
          g.fillText("Hofer + Co dreht das Los …", cx, H * 0.18);
        }
        if (!fertig && t > 3.2) {
          fertig = true; ton.knall();
          welt.explosion(cx, cy, 160, u, ["span", "span", "span", "stern", "❄️"]);
        }
        if (fertig) {
          const k = Math.min(1, (t - 3.2) * 3);
          g.fillStyle = `rgba(255,255,255,${(1 - k) * 0.8})`; g.fillRect(0, 0, W, H);
          g.fillStyle = "#3ddc84"; g.font = `800 ${90 * u}px system-ui,sans-serif`; g.textAlign = "center";
          g.fillText("✓ Gutteil!", cx, cy + 30 * u);
        }
        welt.schritt(dt); welt.zeichnen(g);
      };
    },
  },
  {
    id: "ei", titel: "Das goldene Ei",
    dauer: 5,
    start({ W, H, u, ton, huhn, welt }) {
      ton.whoosh(0); ton.pop(0.75);
      [1.3, 1.7, 2.1, 2.5].forEach((s) => ton.pop(s));
      ton.knall(2.9); ton.gackern(3, 6); ton.glocken(3.4);
      const feld = schneeFeld(60); let auf = false;
      return (g, t, dt) => {
        const v = g.createRadialGradient(W / 2, H * 0.55, 10, W / 2, H * 0.55, W * 0.7);
        v.addColorStop(0, "#5a1220"); v.addColorStop(1, "#14060b"); g.fillStyle = v; g.fillRect(0, 0, W, H);
        schneeZeichnen(g, feld, W, H, t, u);
        const cx = W / 2, boden = H * 0.62, ry = 210 * u, rx = 160 * u;
        if (t < 2.9) {
          const k = Math.min(1, t / 0.75);
          const y = -ry + (boden - (-ry)) * (1 - Math.pow(1 - k, 2)) - (t > 0.75 && t < 1.1 ? Math.sin((t - 0.75) / 0.35 * Math.PI) * 60 * u : 0);
          const wack = t > 1.1 ? Math.sin(t * (12 + t * 8)) * 0.08 * (t - 1) : 0;
          g.save(); g.translate(cx, y); g.rotate(wack);
          const gold = g.createLinearGradient(-rx, -ry, rx, ry);
          gold.addColorStop(0, "#fff3b0"); gold.addColorStop(0.4, "#f2c230"); gold.addColorStop(1, "#a8740d");
          g.fillStyle = gold; g.beginPath(); g.ellipse(0, 0, rx, ry, 0, 0, 7); g.fill();
          g.strokeStyle = "#3b2a05"; g.lineWidth = 5 * u; g.beginPath();
          const risse = Math.floor(Math.max(0, t - 1.2) / 0.4);
          for (let i = 0; i <= Math.min(8, risse * 2); i++) {
            const px = -rx + i * rx / 4, py = (i % 2 ? -25 : 25) * u - 10 * u;
            i ? g.lineTo(px, py) : g.moveTo(px, py);
          }
          g.stroke(); g.restore();
        } else {
          if (!auf) { auf = true; welt.explosion(cx, boden, 120, u, ["konfetti", "konfetti", "stern", "❄️"]); }
          const k = Math.min(1, (t - 2.9) * 2.5);
          // Schalen fliegen weg, das Samichlaus-Huhn springt heraus
          g.fillStyle = "#f2c230";
          g.beginPath(); g.ellipse(cx - k * 420 * u, boden + ry * 0.5 + k * 200 * u, rx, ry * 0.5, -k * 2, 0, Math.PI); g.fill();
          g.beginPath(); g.ellipse(cx + k * 420 * u, boden - ry * 0.5 - k * 260 * u, rx, ry * 0.5, k * 2, Math.PI, 7); g.fill();
          const gr = 140 + k * 260, hy = boden - k * 120 * u + Math.sin(t * 9) * 10 * u;
          g.drawImage(huhn, cx - gr * 1.24 * u / 2, hy - gr * u / 2, gr * 1.24 * u, gr * u);
        }
        welt.schritt(dt); welt.zeichnen(g);
      };
    },
  },
  {
    id: "monster", titel: "Das Spänemonster",
    dauer: 5.2,
    start({ W, H, u, ton, welt }) {
      ton.knurren(0.1);
      const wuerfe = [1.1, 1.6, 2.0, 2.4, 2.75, 3.05, 3.3];
      wuerfe.forEach((s) => ton.whoosh(s - 0.35));
      wuerfe.forEach((s) => ton.pop(s));
      ton.knall(3.6); ton.fanfare(3.8);
      const kugeln = wuerfe.map((s, i) => ({ s, von: i % 2 ? 1 : -1, y: zufall(-0.15, 0.15) }));
      let weg = false;
      return (g, t, dt) => {
        g.fillStyle = "#0d1b2a"; g.fillRect(0, 0, W, H);
        g.fillStyle = "#e8eef5"; g.fillRect(0, H * 0.82, W, H * 0.18);
        const cx = W / 2, cy = H * 0.5;
        const treffer = wuerfe.filter((s) => t >= s).length;
        const r = 260 * u * Math.min(1, t / 0.6) * (1 - treffer * 0.1);
        if (!weg) {
          monster(g, cx + Math.sin(t * 30) * (treffer ? 6 : 0) * u, cy, r, t, treffer ? 1 : 0);
          if (t < 1.1) {
            g.fillStyle = "#fff"; g.fillRect(cx + 150 * u, cy - 330 * u, 520 * u, 110 * u);
            g.fillStyle = "#111"; g.font = `700 ${38 * u}px system-ui,sans-serif`; g.textAlign = "center";
            g.fillText("Grrr … keine Geschenke!", cx + 410 * u, cy - 262 * u);
          }
        }
        for (const k of kugeln) {
          const a = (t - (k.s - 0.35)) / 0.35;
          if (a < 0 || a > 1) continue;
          const x = cx + k.von * (W * 0.55) * (1 - a), y = cy + k.y * H - Math.sin(a * Math.PI) * 120 * u;
          g.fillStyle = "#fff"; g.beginPath(); g.arc(x, y, 40 * u, 0, 7); g.fill();
        }
        if (!weg && t > 3.6) { weg = true; welt.explosion(cx, cy, 170, u, ["span", "stern", "schnee", "konfetti"]); }
        if (weg) {
          g.fillStyle = "#fff"; g.font = `800 ${70 * u}px system-ui,sans-serif`; g.textAlign = "center";
          g.fillText("Monster besiegt! 🎄", cx, cy + 20 * u);
        }
        welt.schritt(dt); welt.zeichnen(g);
      };
    },
  },
  {
    id: "feuerwerk", titel: "Schrauben-Feuerwerk",
    dauer: 5,
    start({ W, H, u, ton, welt }) {
      const raketen = [0.1, 0.6, 1.0, 1.5, 1.9, 2.3, 2.6, 2.9, 3.2].map((s) => ({ s, x: zufall(0.15, 0.85), h: zufall(0.18, 0.45), knall: false }));
      raketen.forEach((r) => { ton.whoosh(r.s); ton.knall(r.s + 0.8); });
      ton.fanfare(3.6);
      return (g, t, dt) => {
        // Erstes Bild ganz dunkel, danach Nachleuchten der Funken
        g.fillStyle = t < 0.1 ? "#040814" : "rgba(4,8,20,.35)"; g.fillRect(0, 0, W, H);
        for (const r of raketen) {
          const a = (t - r.s) / 0.8;
          if (a < 0) continue;
          const x = r.x * W, y = H - (H - r.h * H) * Math.min(1, a);
          if (a < 1) { g.fillStyle = "#ffd166"; g.beginPath(); g.arc(x, y, 7 * u, 0, 7); g.fill(); emoji(g, "🔩", x, y + 30 * u, 40 * u, Math.PI); }
          else if (!r.knall) {
            r.knall = true;
            const arten = wahl([["⚙️", "stern", "konfetti"], ["🔩", "stern", "schnee"], ["❄️", "konfetti", "stern"], ["🐔", "konfetti", "span"], ["🎄", "stern", "span"]]);
            for (let i = 0; i < 70; i++) {
              const w = (i / 70) * Math.PI * 2, v = zufall(300, 650) * u;
              welt.dazu({ x, y, vx: Math.cos(w) * v, vy: Math.sin(w) * v, art: wahl(arten), r: zufall(10, 22) * u,
                farbe: wahl(FARBEN.concat(["#ffe27a", "#ffffff"])), vw: zufall(-5, 5), schwer: 260 * u, leben: zufall(1.4, 2.2) });
            }
          }
        }
        welt.schritt(dt); welt.zeichnen(g);
      };
    },
  },
  {
    id: "huehner", titel: "Hühner-Alarm",
    dauer: 4.8,
    start({ W, H, u, ton, huhn, welt }) {
      for (let i = 0; i < 8; i++) ton.gackern(i * 0.42, 3);
      ton.glocken(3.4);
      const herde = Array.from({ length: 34 }, () => ({ s: zufall(0, 2.6), y: zufall(0.12, 0.9), v: zufall(0.35, 0.8), gr: zufall(90, 200), h: zufall(0, 6) }));
      return (g, t, dt) => {
        g.fillStyle = "#0f3d24"; g.fillRect(0, 0, W, H);
        g.fillStyle = "#e8eef5"; g.fillRect(0, H * 0.88, W, H * 0.12);
        const liste = herde.slice().sort((a, b) => a.y - b.y);
        for (const c of liste) {
          const a = t - c.s; if (a < 0) continue;
          const x = W + 200 * u - a * c.v * W, y = c.y * H - Math.abs(Math.sin(a * 9 + c.h)) * 30 * u;
          if (x < -300 * u) continue;
          g.save(); g.translate(x, y); g.scale(-1, 1);
          g.drawImage(huhn, -c.gr * 0.62 * u, -c.gr * 0.5 * u, c.gr * 1.24 * u, c.gr * u); g.restore();
          if (Math.random() < 0.02) welt.dazu({ x, y, vx: zufall(-80, 80) * u, vy: -200 * u, art: "schnee", r: 14 * u, schwer: 300 * u, leben: 1.2, vw: 3 });
        }
        if (t > 3.2) {
          const k = Math.min(1, (t - 3.2) * 2);
          g.globalAlpha = k; g.fillStyle = "#fff"; g.font = `800 ${80 * u}px system-ui,sans-serif`; g.textAlign = "center";
          g.fillText("Gaaack! Wir haben's!", W / 2, H * 0.45); g.globalAlpha = 1;
        }
        welt.schritt(dt); welt.zeichnen(g);
      };
    },
  },
];

function Animation({ art, ton, fertig }) {
  const lw = useRef(null);
  useEffect(() => {
    const el = lw.current; if (!el) return undefined;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    // Ohne gemessene Grösse (gerade erst eingeblendet) den ganzen Bildschirm nehmen
    const W = el.clientWidth || window.innerWidth, H = el.clientHeight || window.innerHeight;
    el.width = W * dpr; el.height = H * dpr;
    const g = el.getContext("2d"); g.scale(dpr, dpr);
    const u = Math.min(W / 1920, H / 1080) * 1.6;
    const huhn = new Image();
    huhn.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(weissesHuhn(ZUSATZ.samichlaus));
    const welt = teilchenWelt();
    // Zeitlupe: Bild und Ton um LANGSAM gestreckt
    const z = (f) => (a = 0, ...r) => f(a * LANGSAM, ...r);
    const tonL = { ...ton, glocken: z(ton.glocken), gackern: z(ton.gackern), whoosh: z(ton.whoosh), pop: z(ton.pop),
      knall: z(ton.knall), knurren: z(ton.knurren), fanfare: z(ton.fanfare),
      brummen: (a = 0, d = 2.5) => ton.brummen(a * LANGSAM, d * LANGSAM) };
    // Ein Huhn, das noch nicht geladen ist, kann das ganze Bild verschlucken
    // (Patrick: „manche Animationen sieht man nicht, aber man hört was“):
    // darum erst loslegen, wenn es da ist, höchstens 1 Sekunde warten
    let zeichner = null, fehlerGemeldet = false;
    let vorher = performance.now(), start = vorher, raf = 0, gemeldet = false;
    const schritt = (jetzt) => {
      if (!zeichner) {
        if (!(huhn.complete && huhn.naturalWidth) && jetzt - start < 1000) { raf = requestAnimationFrame(schritt); return; }
        start = vorher = jetzt;
        const bild = huhn.complete && huhn.naturalWidth ? huhn : document.createElement("canvas");
        zeichner = art.start({ W, H, u, ton: tonL, huhn: bild, welt });
      }
      const t = (jetzt - start) / 1000 / LANGSAM, dt = Math.min(0.05, (jetzt - vorher) / 1000) / LANGSAM; vorher = jetzt;
      g.save();
      try { zeichner(g, t, dt); } catch (e) {
        // Eine Animation darf das Wichteln nie aufhalten; gemerkt wird es trotzdem
        if (!fehlerGemeldet) { fehlerGemeldet = true; try { alt.fehlerMerken?.("Wichteln " + art.id, String((e && e.message) || e)); } catch (f) { /* egal */ } }
      }
      g.restore();
      if (t >= art.dauer && !gemeldet) { gemeldet = true; fertig(); return; }
      raf = requestAnimationFrame(schritt);
    };
    raf = requestAnimationFrame(schritt);
    return () => cancelAnimationFrame(raf);
  }, [art]);
  return <canvas ref={lw} className="wi-leinwand" data-wi-animation={art.id} />;
}

// Konfetti und Schnee hinter dem Namen
function Nachspiel() {
  const lw = useRef(null);
  useEffect(() => {
    const el = lw.current; if (!el) return undefined;
    const W = el.clientWidth || window.innerWidth, H = el.clientHeight || window.innerHeight; el.width = W; el.height = H;
    const g = el.getContext("2d"); const u = Math.min(W / 1920, H / 1080) * 1.6;
    const welt = teilchenWelt(); let raf = 0, vorher = performance.now();
    welt.explosion(W / 2, H * 0.45, 140, u, ["konfetti", "konfetti", "stern", "span"]);
    const schritt = (jetzt) => {
      const dt = Math.min(0.05, (jetzt - vorher) / 1000); vorher = jetzt;
      if (Math.random() < 0.5) welt.dazu({ x: zufall(0, W), y: -20, vx: zufall(-40, 40) * u, vy: 60 * u, art: wahl(["konfetti", "schnee", "span"]),
        r: zufall(8, 18) * u, farbe: wahl(FARBEN.concat(SPAN_FARBEN)), vw: zufall(-4, 4), schwer: 80 * u, leben: 8 });
      g.clearRect(0, 0, W, H); welt.schritt(dt); welt.zeichnen(g);
      raf = requestAnimationFrame(schritt);
    };
    raf = requestAnimationFrame(schritt);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={lw} className="wi-leinwand wi-leinwand--hinten" />;
}

const SPRUECHE = [
  "Das Huhn hat entschieden.",
  "Toleranz ±0.01: genau getroffen!",
  "Das Spänemonster hat's freigegeben.",
  "Erstmuster i.O., ab zum Tisch!",
  "Ho ho ho, die Maschine hat gesprochen.",
  "Kein Ausschuss heute: du bist dran!",
  "Der Samichlaus-Güggel hat gekräht.",
  "Stückzeit läuft, also los!",
  "Spannzange auf, Geschenk raus!",
];

// =================================================================
//  DAS RAD
// =================================================================
function Rad({ namen, gRef, wolke, gewinner }) {
  const n = namen.length;
  const s = 360 / Math.max(1, n);
  const R = 470;
  const pkt = (grad, r) => { const a = (grad - 90) * Math.PI / 180; return [Math.cos(a) * r, Math.sin(a) * r]; };
  const schrift = Math.max(18, Math.min(46, 900 / Math.max(n, 1) + 6));
  // Wolke über dem Zeiger: ±1.5 Stücke, damit man etwa drei Namen ahnt,
  // höchstens ±40°, damit bei wenigen Namen nicht das halbe Rad zu ist
  const halb = Math.min(50, Math.max(14, s * 1.5));
  const [w1x, w1y] = pkt(-halb, R + 20), [w2x, w2y] = pkt(halb, R + 20);
  return (
    <svg className="wi-rad" viewBox="-520 -540 1040 1060" data-wi="rad">
      <defs>
        <filter id="wi-weich" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="10" /></filter>
        <radialGradient id="wi-nabe"><stop offset="0" stopColor="#fff6cf" /><stop offset="1" stopColor="#c9a24a" /></radialGradient>
      </defs>
      <circle r={R + 22} fill="#c9a24a" />
      {Array.from({ length: 36 }, (_, i) => { const [x, y] = pkt(i * 10, R + 11); return <circle key={i} cx={x} cy={y} r="6" fill={i % 2 ? "#fff7c2" : "#ff4d4d"} className="wi-lampe" style={{ animationDelay: (i % 2) * 0.4 + "s" }} />; })}
      <g ref={gRef}>
        {namen.map((name, i) => {
          const a = i * s, b = (i + 1) * s;
          const [x1, y1] = pkt(a, R), [x2, y2] = pkt(b, R);
          const d = n === 1 ? `M0 ${-R} A${R} ${R} 0 1 1 -0.01 ${-R} Z` : `M0 0 L${x1} ${y1} A${R} ${R} 0 ${s > 180 ? 1 : 0} 1 ${x2} ${y2} Z`;
          const mitte = a + s / 2;
          return (
            <g key={name} className={gewinner === i ? "wi-stueck wi-stueck--treffer" : "wi-stueck"}>
              <path d={d} fill={FARBEN[i % FARBEN.length]} stroke="#fff" strokeWidth="3" />
              <text transform={`rotate(${mitte - 90}) translate(${R - 28} 0)`} textAnchor="end" dominantBaseline="middle"
                fontSize={schrift} fontWeight="800" fill="#fff">{name}</text>
            </g>
          );
        })}
      </g>
      <circle r="78" fill="url(#wi-nabe)" stroke="#fff" strokeWidth="6" />
      <text textAnchor="middle" dominantBaseline="central" fontSize="70">🎄</text>
      {wolke && (
        <g className="wi-wolke" data-wi="wolke">
          <circle r={R + 34} fill="#0b1a38" stroke="#c9a24a" strokeWidth="14" />
          {Array.from({ length: 14 }, (_, i) => {
            const [x, y] = pkt(i * 360 / 14 + 10, R * (i % 2 ? 0.55 : 0.82));
            return <text key={i} x={x} y={y} textAnchor="middle" dominantBaseline="middle" fontSize="54" fill="#dfe9f5" opacity=".7">❄</text>;
          })}
          <text x="0" y="-30" textAnchor="middle" dominantBaseline="middle" fontSize="300" fill="#f2c230" className="wi-frage">?</text>
          <text x="0" y="190" textAnchor="middle" dominantBaseline="middle" fontSize="56" fontWeight="800" fill="#fff">Wer ist's?</text>
        </g>
      )}
      {/* Zeiger oben: ein Tannenbaum-Dreieck */}
      <path d="M-34 -548 L34 -548 L0 -468 Z" fill="#c8102e" stroke="#fff" strokeWidth="6" />
    </svg>
  );
}

// =================================================================
//  PIN
// =================================================================
function PinFeld({ ok, abbrechen }) {
  const [pin, setPin] = useState("");
  const [falsch, setFalsch] = useState(false);
  const pruefen = useCallback(async (p) => {
    if (await pinRichtig(p)) ok();
    else { setFalsch(true); setPin(""); setTimeout(() => setFalsch(false), 900); }
  }, [ok]);
  const druecken = (z) => {
    if (z === "⌫") { setPin((p) => p.slice(0, -1)); return; }
    const neu = (pin + z).slice(0, 4);
    setPin(neu);
    if (neu.length === 4) pruefen(neu);
  };
  useEffect(() => {
    const taste = (e) => {
      if (/^[0-9]$/.test(e.key)) druecken(e.key);
      else if (e.key === "Backspace") druecken("⌫");
    };
    window.addEventListener("keydown", taste);
    return () => window.removeEventListener("keydown", taste);
  });
  return (
    <div className={"wi-pin" + (falsch ? " wi-pin--falsch" : "")} data-wi="pin">
      <div className="wi-pin__titel">🎁 Wichteln</div>
      <div className="wi-pin__punkte">{[0, 1, 2, 3].map((i) => <span key={i} className={i < pin.length ? "voll" : ""} />)}</div>
      <div className="wi-pin__tasten">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9", "✕", "0", "⌫"].map((z) => (
          <button key={z} type="button" data-wi-taste={z}
            onClick={() => (z === "✕" ? abbrechen() : druecken(z))}>{z}</button>
        ))}
      </div>
    </div>
  );
}

// =================================================================
//  DAS GANZE
// =================================================================
export default function Wichteln({ zu }) {
  const [offen, setOffen] = useState(false);
  const [alle, setAlle] = useState(null);
  const [fehler, setFehler] = useState("");
  const [stand, setStand] = useState(standLesen);
  const [phase, setPhase] = useState("bereit"); // bereit, dreht, trommel, animation, name
  const [wolke, setWolke] = useState(false);
  const [ergebnis, setErgebnis] = useState(null);
  const [einstellen, setEinstellen] = useState(false);
  const [neuFragen, setNeuFragen] = useState(false);
  const [tonAn, setTonAn] = useState(true);
  const ton = useMemo(tonWerk, []);
  const gRef = useRef(null);
  const winkel = useRef(0);
  const zuletzt = useRef([]);

  useEffect(() => { setTonAn(ton.an); }, [ton]);
  useEffect(() => { localStorage.setItem(SPEICHER, JSON.stringify(stand)); }, [stand]);

  // Namen holen, sobald die PIN stimmt
  useEffect(() => {
    if (!offen) return;
    (async () => {
      try {
        const { data, error } = await alt.zeitlimit(Promise.resolve(alt.db.rpc("wichtel_namen")), 15000, "Wichtel-Namen");
        if (error) throw error;
        const liste = (data || []).map((x) => (typeof x === "string" ? x : Object.values(x || {})[0])).filter(Boolean);
        setAlle([...new Set(liste)].sort((a, b) => a.localeCompare(b, "de")));
      } catch (e) {
        setFehler(/wichtel_namen|function|404|PGRST/i.test(String(e && (e.message || e.code)))
          ? "Die Namensliste fehlt in der Datenbank (sql/wichteln.sql)." : "Namen konnten nicht geladen werden: " + alt.fehlertext(e));
        setAlle([]);
      }
    })();
  }, [offen]);

  const gezogenNamen = useMemo(() => new Set(stand.gezogen.map((x) => x.name)), [stand]);
  const imRad = useMemo(() => (alle || []).filter((n) => !gezogenNamen.has(n) && !stand.weg.includes(n)), [alle, gezogenNamen, stand]);
  const teilnehmer = (alle || []).filter((n) => !stand.weg.includes(n)).length;
  const geschenke = stand.geschenke || teilnehmer;
  const freieNr = useMemo(() => {
    const vergeben = new Set(stand.gezogen.map((x) => x.nr));
    return Array.from({ length: geschenke }, (_, i) => i + 1).filter((z) => !vergeben.has(z));
  }, [stand, geschenke]);

  const radSetzen = (w) => { winkel.current = w; if (gRef.current) gRef.current.setAttribute("transform", `rotate(${w})`); };
  useEffect(() => { radSetzen(winkel.current); });

  // Escape: zuerst Einstellungen zu, sonst das Wichteln (nicht mitten im Drehen)
  useEffect(() => {
    const taste = (e) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault(); e.stopPropagation();
      if (einstellen) setEinstellen(false);
      else if (phase === "bereit" || phase === "name" || !offen) zu();
    };
    window.addEventListener("keydown", taste, true);
    return () => window.removeEventListener("keydown", taste, true);
  }, [einstellen, phase, offen, zu]);

  const drehen = () => {
    if (phase !== "bereit" || !imRad.length || !freieNr.length) return;
    ton.weck();
    const n = imRad.length, s = 360 / n;
    const ziel = zufallGanz(n);
    // Seit 1.1235.0 kommt die Nummer aus der Datenbank (geheime Nummern aus
    // HOFERTIME): nie das eigene Geschenk, am Schluss bleibt niemand mit dem
    // eigenen übrig. Ohne Antwort zufällig wie vorher.
    let nr = freieNr[zufallGanz(freieNr.length)];
    Promise.resolve(alt.db.rpc("wichtel_geschenk", {
      p_vorname: imRad[ziel], p_vergeben: stand.gezogen.map((x) => x.nr), p_weg: stand.weg, p_offen: imRad,
    })).then(({ data, error }) => {
      const z = Number(Array.isArray(data) ? Object.values(data[0] || {})[0] : data);
      if (!error && z > 0) nr = z;
    }, () => {});
    // Endwinkel: der Zeiger oben zeigt auf Stück „ziel“, irgendwo in dessen Mitte
    const imStueck = (ziel + zufall(0.2, 0.8)) * s;
    const start = winkel.current;
    const basis = start - (((start % 360) + 360) % 360);
    const ende = basis + 360 * (6 + zufallGanz(3)) + (360 - imStueck);
    const t0 = performance.now();
    let letztesStueck = -1, wolkeDa = false;
    setPhase("dreht"); setWolke(false); setErgebnis(null);
    const schritt = (jetzt) => {
      const k = Math.min(1, (jetzt - t0) / DREH_MS);
      const e = 1 - Math.pow(1 - k, 4);
      const w = start + (ende - start) * e;
      radSetzen(w);
      const stueck = Math.floor(((((-w) % 360) + 360) % 360) / s);
      if (stueck !== letztesStueck) { letztesStueck = stueck; ton.tick(); }
      if (!wolkeDa && DREH_MS - (jetzt - t0) < WOLKE_VOR_MS) { wolkeDa = true; setWolke(true); ton.whoosh(); }
      if (k < 1) requestAnimationFrame(schritt);
      else {
        setPhase("trommel"); ton.trommel(TROMMEL_MS / 1000);
        const frei = ANIMATIONEN.filter((a) => !zuletzt.current.includes(a.id));
        const art = wahl(frei.length ? frei : ANIMATIONEN);
        zuletzt.current = [art.id, ...zuletzt.current].slice(0, 3);
        setTimeout(() => { setErgebnis({ name: imRad[ziel], nr, index: ziel, art, spruch: wahl(SPRUECHE) }); setPhase("animation"); }, TROMMEL_MS);
      }
    };
    requestAnimationFrame(schritt);
  };

  // Enter oder Leertaste: drehen bzw. nach dem Namen weiter (Patrick
  // 14. Dezember 2026: „einfach mit Enter oder Leertaste bestätigen und
  // wieder drehen“)
  const tasteRef = useRef(null);
  tasteRef.current = () => {
    if (einstellen) return;
    if (phase === "bereit") drehen();
    else if (phase === "name") weiter();
  };
  useEffect(() => {
    if (!offen) return undefined;
    const taste = (e) => {
      if ((e.key !== "Enter" && e.key !== " ") || e.repeat || e.defaultPrevented) return;
      if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      e.preventDefault();
      // Sonst löst ein angeklickter Knopf mit Fokus dieselbe Taste ein zweites Mal aus
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      tasteRef.current();
    };
    window.addEventListener("keydown", taste);
    return () => window.removeEventListener("keydown", taste);
  }, [offen]);

  const animationFertig = useCallback(() => { setPhase("name"); ton.fanfare(); }, [ton]);

  const weiter = () => {
    if (!ergebnis) return;
    // Erst jetzt merken: das Rad wird ohne diesen Namen neu gezeichnet
    setStand((st) => ({ ...st, gezogen: [...st.gezogen, { name: ergebnis.name, nr: ergebnis.nr, zeit: new Date().toISOString() }] }));
    setErgebnis(null); setWolke(false); setPhase("bereit");
  };

  const rueckgaengig = () => setStand((st) => ({ ...st, gezogen: st.gezogen.slice(0, -1) }));
  const neuStarten = () => { setStand({ gezogen: [], weg: [], geschenke: 0 }); setNeuFragen(false); setEinstellen(false); };
  const wegUmschalten = (name) => setStand((st) => ({ ...st, weg: st.weg.includes(name) ? st.weg.filter((x) => x !== name) : [...st.weg, name] }));
  const geschenkeSetzen = (z) => setStand((st) => ({ ...st, geschenke: Math.max(1, Math.min(200, z)) }));

  const halt = (e) => e.stopPropagation();

  if (!offen) {
    return (
      <div className="wi-huelle wi-huelle--pin" data-spiel-offen="" onPointerDown={halt}>
        <PinFeld ok={() => setOffen(true)} abbrechen={zu} />
      </div>
    );
  }

  const fertig = imRad.length === 0 && (alle || []).length > 0;
  return (
    <div className="wi-huelle" data-spiel-offen="" data-wi="wichteln" onPointerDown={halt}>
      <div className="wi-kopf">
        <div className="wi-titel">🎁 Hofer-Wichteln <small>Geschenke auf dem Tisch vor dem Wintergarten</small></div>
        <div className="wi-kopf__knoepfe">
          <button type="button" data-wi="ton" onClick={() => setTonAn(ton.umschalten())}>{tonAn ? "🔊" : "🔇"}</button>
          <button type="button" data-wi="einstellen" disabled={phase !== "bereit"} onClick={() => setEinstellen(true)}>⚙️</button>
          <button type="button" data-wi="zu" disabled={phase === "dreht" || phase === "trommel" || phase === "animation"} onClick={zu}>✕</button>
        </div>
      </div>
      <div className="wi-mitte">
        <div className="wi-radplatz">
          {alle === null ? <div className="wi-hinweis">Namen werden geladen …</div>
            : fehler ? <div className="wi-hinweis">{fehler}</div>
            : fertig ? <div className="wi-hinweis wi-hinweis--gross">🎄 Alle haben ihr Geschenk!<br />Frohe Weihnachten! 🐔</div>
            : <Rad namen={imRad} gRef={gRef} wolke={wolke && phase !== "name"} gewinner={phase === "name" && ergebnis ? ergebnis.index : null} />}
        </div>
        <div className="wi-seite">
          <button type="button" className="wi-drehen" data-wi="drehen"
            disabled={phase !== "bereit" || !imRad.length || !freieNr.length} onClick={drehen}>
            {phase === "bereit" ? "Drehen!" : "…"}
          </button>
          <div className="wi-zahl">Noch im Rad: <b>{imRad.length}</b> · Freie Geschenke: <b>{freieNr.length}</b></div>
          {!freieNr.length && imRad.length > 0 && <div className="wi-hinweis">Keine Geschenknummer mehr frei. Unter ⚙️ mehr Geschenke einstellen.</div>}
          <div className="wi-liste" data-wi="gezogen">
            {stand.gezogen.slice().reverse().map((x) => (
              <div key={x.name} className="wi-liste__zeile"><span>{x.name}</span><b>Nr. {x.nr}</b></div>
            ))}
          </div>
        </div>
      </div>

      {phase === "trommel" && <div className="wi-trommel" data-wi="trommel"><span>🥁</span>Trommelwirbel …</div>}
      {phase === "animation" && ergebnis && <Animation art={ergebnis.art} ton={ton} fertig={animationFertig} />}
      {phase === "name" && ergebnis && (
        <div className="wi-name" data-wi="name">
          <Nachspiel />
          <div className="wi-name__karte">
            <div className="wi-name__spruch">{ergebnis.spruch}</div>
            <div className="wi-name__name">{ergebnis.name}</div>
            <div className="wi-name__auftrag">Geh Geschenk <span className="wi-name__nr" data-wi="nr">Nr. {ergebnis.nr}</span> holen!</div>
            <div className="wi-name__wo">Auf dem Tisch vor dem Eingang zum Wintergarten 🎄</div>
            <button type="button" className="wi-drehen" data-wi="weiter" onClick={weiter}>Weiter</button>
          </div>
        </div>
      )}

      {einstellen && (
        <div className="wi-einstellen" data-wi="einstellungen">
          <div className="wi-einstellen__box">
            <h3>Wichteln einstellen</h3>
            <div className="wi-einstellen__zeile">
              Anzahl Geschenke:
              <button type="button" onClick={() => geschenkeSetzen(geschenke - 1)}>−</button>
              <b data-wi="geschenke">{geschenke}</b>
              <button type="button" onClick={() => geschenkeSetzen(geschenke + 1)}>+</button>
            </div>
            <div className="wi-einstellen__text">Wer nicht dabei ist, antippen (durchgestrichen = nicht im Rad):</div>
            <div className="wi-einstellen__namen">
              {(alle || []).map((nm) => (
                <button type="button" key={nm} data-wi-name={nm}
                  className={(stand.weg.includes(nm) ? "weg " : "") + (gezogenNamen.has(nm) ? "gezogen" : "")}
                  onClick={() => wegUmschalten(nm)}>{nm}</button>
              ))}
            </div>
            <div className="wi-einstellen__unten">
              <button type="button" disabled={!stand.gezogen.length} onClick={rueckgaengig}>Letzte Ziehung zurück</button>
              {!neuFragen
                ? <button type="button" data-wi="neu" onClick={() => setNeuFragen(true)}>Alles neu starten</button>
                : <button type="button" className="wi-rot" data-wi="neu-ja" onClick={neuStarten}>Wirklich alles löschen?</button>}
              <button type="button" className="wi-haupt" onClick={() => { setEinstellen(false); setNeuFragen(false); }}>Fertig</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
