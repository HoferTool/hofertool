// =================================================================
//  WINTER IM PAUSENRAUM (seit 1.1230.0, Wunsch Patrick 14. Dezember 2026:
//  „das ganze etwas winterlich schöner, die ganze Oberfläche, Schnee und so“)
//
//  Nur im Dezember und nur in der Anzeige: leise fallender Schnee über
//  dem ganzen Bildschirm, Schneehaufen am unteren Rand und Schneehauben
//  auf den Kacheln (CSS an .ib-winter). Klicks gehen durch (pointer-events
//  none). Der Schnee zeichnet nur rund 30 Bilder je Sekunde und ruht, wenn
//  der Tab verborgen ist, damit der Bildschirm-PC nicht ins Schwitzen kommt.
// =================================================================
import { useEffect, useRef } from "react";

export default function Winter({ huelle }) {
  const lw = useRef(null);
  useEffect(() => {
    huelle.classList.add("ib-winter");
    return () => huelle.classList.remove("ib-winter");
  }, [huelle]);
  useEffect(() => {
    const el = lw.current; if (!el) return undefined;
    const g = el.getContext("2d");
    let W = 0, H = 0, flocken = [];
    const neu = (oben) => ({ x: Math.random() * W, y: oben ? -10 : Math.random() * H, r: 1.5 + Math.random() * 3.5,
      v: 25 + Math.random() * 45, w: Math.random() * 6, a: 0.55 + Math.random() * 0.4 });
    const groesse = () => {
      W = el.clientWidth; H = el.clientHeight; el.width = W; el.height = H;
      const n = Math.round(Math.min(220, W * H / 11000));
      flocken = Array.from({ length: n }, () => neu(false));
    };
    groesse();
    window.addEventListener("resize", groesse);
    let raf = 0, vorher = performance.now(), letztes = 0;
    const schritt = (jetzt) => {
      raf = requestAnimationFrame(schritt);
      if (document.hidden || jetzt - letztes < 33) return;
      letztes = jetzt;
      const dt = Math.min(0.1, (jetzt - vorher) / 1000); vorher = jetzt;
      g.clearRect(0, 0, W, H);
      for (const f of flocken) {
        f.y += f.v * dt; f.x += Math.sin(jetzt / 1000 + f.w) * 12 * dt;
        if (f.y > H + 10) Object.assign(f, neu(true));
        g.globalAlpha = f.a; g.fillStyle = "#fff";
        g.beginPath(); g.arc(f.x, f.y, f.r, 0, 7); g.fill();
      }
      g.globalAlpha = 1;
    };
    raf = requestAnimationFrame(schritt);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", groesse); };
  }, []);
  return (
    <>
      <canvas ref={lw} className="ib-winter__schnee" aria-hidden="true" data-ib="winter" />
      <svg className="ib-winter__haufen" viewBox="0 0 1920 60" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 60 L0 34 C120 8 240 30 360 22 C520 10 620 40 780 26 C940 12 1040 36 1200 24 C1360 12 1460 38 1620 26 C1760 16 1840 30 1920 22 L1920 60 Z" fill="#fff" />
        <path d="M0 60 L0 44 C160 30 300 46 480 38 C680 30 820 50 1000 40 C1200 30 1400 50 1600 40 C1760 34 1860 44 1920 40 L1920 60 Z" fill="#e3eef9" />
      </svg>
    </>
  );
}
