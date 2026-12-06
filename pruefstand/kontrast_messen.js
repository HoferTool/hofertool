// Kontrastmessung für pb_dunkel.py: Schrift, Felder und Listeneinträge
() => [...(() => {
  // color-mix() (durchsichtige Schnellvorschau seit 1.393.0) liefert
  // „color(srgb 1 1 1 / 0.7)“ mit Werten 0–1 statt rgb() mit 0–255
  const farbe = s => { const m = s.match(/[\d.]+/g); if (!m) return null; const z = m.map(Number);
    if (/^color\(srgb/.test(s)) return z.map((v, i) => i < 3 ? v * 255 : v); return z; };
  const lum = c => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; };
    return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); };
  const grund = el => { let ebenen = []; let e = el;
    while (e && e.nodeType === 1) { const st = getComputedStyle(e);
      if (st.backgroundImage && st.backgroundImage !== 'none') return null;
      const c = farbe(st.backgroundColor); if (c && (c[3] === undefined || c[3] > 0)) { ebenen.push(c); if (c[3] === undefined || c[3] >= .99) break; }
      e = e.parentElement; }
    let r = [255, 255, 255];
    if (!ebenen.length) r = document.body.classList.contains('dunkel') ? [20, 24, 29] : [255, 255, 255];
    for (let i = ebenen.length - 1; i >= 0; i--) { const c = ebenen[i], a = c[3] === undefined ? 1 : c[3];
      if (i === ebenen.length - 1 && a < 1) { const b = document.body.classList.contains('dunkel') ? [20,24,29] : [255,255,255]; r = b; }
      r = r.map((v, k) => v * (1 - a) + c[k] * a); }
    return r; };
  const aus = [];
  const wurzel = window.__kWurzel || document.body; window.__kWurzel = null;
  for (const el of [wurzel, ...wurzel.querySelectorAll('*')]) {
    if (!el.offsetParent && getComputedStyle(el).position !== 'fixed') continue;
    const t = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent.trim()).join('').trim();
    if (!t) continue;
    const st = getComputedStyle(el); if (st.visibility === 'hidden' || +st.opacity < .3) continue;
    if (el.closest('svg, canvas, .eba-seite, .eba-zseite, .excelansicht__blatt, .pw-balken, .nb-blatt')) continue;
    const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) continue;
    const c = farbe(st.webkitTextFillColor || st.color); const g = grund(el); if (!c || !g) continue;
    const a = lum(c), b = lum(g); const k = (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
    if (k < 2.2) aus.push({ k: +k.toFixed(2), cls: (el.className && el.className.baseVal === undefined ? el.className : el.tagName) + ' < ' + (el.parentElement.className || el.parentElement.tagName), t: t.slice(0, 30) + ' [' + (st.webkitTextFillColor || st.color) + ' / ' + g.map(Math.round) + ']' });
  }
  return aus; })(), ...(() => {
  const farbe = s => { const m = s.match(/[\d.]+/g); if (!m) return null; const z = m.map(Number);
    if (/^color\(srgb/.test(s)) return z.map((v, i) => i < 3 ? v * 255 : v); return z; };
  const lum = c => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; };
    return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); };
  const grund = el => { let e = el; let r = null;
    while (e && e.nodeType === 1) { const c = farbe(getComputedStyle(e).backgroundColor); if (c && (c[3] === undefined || c[3] > .9)) return c; e = e.parentElement; }
    return [20,24,29]; };
  const k = (a, b) => { a = lum(a); b = lum(b); return (Math.max(a, b) + .05) / (Math.min(a, b) + .05); };
  const aus = [];
  for (const el of document.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]):not([type=hidden]), select, textarea')) {
    if (!el.offsetParent) continue;
    const st = getComputedStyle(el); const c = farbe(st.webkitTextFillColor && st.webkitTextFillColor !== st.color ? st.webkitTextFillColor : st.color);
    const g = grund(el); if (c && g) { const kk = k(c, g); if (kk < 2.5) aus.push({ k: +kk.toFixed(2), cls: 'FELD ' + el.tagName + '.' + el.className + ' #' + el.id + ' < ' + (el.parentElement.className||''), t: (el.value || el.placeholder || '').slice(0, 30) }); }
    if (el.tagName === 'SELECT') for (const o of el.options) { const so = getComputedStyle(o); const oc = farbe(so.webkitTextFillColor || so.color), ob = farbe(so.backgroundColor);
      const obg = ob && ob[3] !== 0 ? ob : [255,255,255]; const kk = k(oc, obg);
      if (kk < 2.5) { aus.push({ k: +kk.toFixed(2), cls: 'OPTION in ' + el.className + ' #' + el.id + ' < ' + (el.parentElement.className||''), t: o.textContent.slice(0, 30) }); break; } }
  }
  return aus; })()]
