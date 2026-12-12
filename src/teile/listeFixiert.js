// Suchlisten mit festem Kopf (Patrick 12. Dezember 2026: „wenn man im erp in
// den suchleisten nach unten scrollt, sollen der kopfbereich und die
// suchleiste und die spaltenbeschriftung fixiert sein“).
//
// Warum eine eigene Rollfläche statt position: sticky an der Seite:
// html und body haben overflow-x: hidden, damit ist body selbst eine
// (nie rollende) Rollfläche und sticky klebt dort nie. Darum rollt die
// Liste in ihrer eigenen Hülle, die genau bis zum unteren Bildrand reicht:
// Kopf, Kacheln und Suche bleiben stehen, nur die Zeilen rollen, und der
// Spaltenkopf klebt oben in der Hülle (CSS .liste-fixiert).
// Bleibt unter der Suche zu wenig Platz (Handy, iPad quer mit Tastatur), ist
// die Liste mindestens ein Drittel der Höhe hoch; die Seite rollt dann zuerst
// Kopf und Kacheln weg, damit genug Zeilen sichtbar sind (Handy: bis die
// Suche oben steht).
// In Fenstern (Dialogen) nichts ändern: dort rollt das Fenster selbst.
import { useLayoutEffect, useRef } from "react";

export function useListeFixiert(an = true) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!an || !el || el.closest(".dialog, [role=dialog], .dialog-huelle, .fenster")) return;
    let rahmen = 0;
    const setzen = () => {
      rahmen = 0;
      if (!el.isConnected) return;
      const h = window.innerHeight;
      const oben = el.getBoundingClientRect().top + (window.scrollY || 0);
      const rest = Math.floor(h - oben - 18);
      // Handy: Kopf und Kacheln rollen weg; die Liste ist so hoch, dass sie
      // genau am Bildrand endet, wenn die Suche oben am Bildschirm steht.
      let mind = Math.max(240, Math.round(h * 0.33));
      if (window.innerWidth < 700) {
        const elOben = el.getBoundingClientRect().top;
        const suche = [...document.querySelectorAll(".mat-kopf, .kalk-suche")]
          .filter((s) => s.offsetParent && s.getBoundingClientRect().top < elOben).pop();
        const abstand = suche ? elOben - suche.getBoundingClientRect().top : 0;
        mind = Math.max(Math.round(h * 0.45), Math.floor(h - abstand - 18));
      }
      const hoehe = Math.max(rest, mind);
      el.style.maxHeight = hoehe + "px";
    };
    const planen = () => { if (!rahmen) rahmen = requestAnimationFrame(setzen); };
    el.classList.add("liste-fixiert");
    setzen();
    window.addEventListener("resize", planen);
    // Inhalt über der Liste ändert sich (Hinweise, umbrechende Haken) → neu messen
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(planen) : null;
    if (ro) { ro.observe(document.body); if (el.parentElement) ro.observe(el.parentElement); }
    return () => {
      window.removeEventListener("resize", planen);
      if (ro) ro.disconnect();
      if (rahmen) cancelAnimationFrame(rahmen);
      el.classList.remove("liste-fixiert");
      el.style.maxHeight = "";
    };
  }, [an]);
  return ref;
}
