(function () {
// =================================================================
//  GRIDFINITY: STEP-Datei schreiben (seit 1.1140.0, Patrick: „baue noch
//  die Möglichkeit für eine STEP-Datei ein“), damit Boxen und Platten im
//  CAD weiterbearbeitet werden können. Seit 1.1183.0 auch im Einlagen
//  Generator (public/einlagen/): vite.config.js legt diese Datei beim Bauen
//  als einlagen/step.js ab (ohne export, als window.hoferStep).
//  Das Netz besteht aus Dreiecken und aus mehreren sich überlappenden,
//  je für sich geschlossenen Körpern (nichts wird abgezogen). Darum wird
//  jeder Körper ein eigener fester Körper (MANIFOLD_SOLID_BREP) aus ebenen
//  Dreiecksflächen; im CAD lassen sie sich mit „Vereinigen“ zu einem
//  Körper machen. Format AP214, Einheit mm.
// =================================================================

// Teile des Netzes, die über gemeinsame Punkte zusammenhängen
function koerper(netz) {
  const t = netz.tri, np = netz.pos.length / 3;
  const eltern = new Int32Array(np).map((_, i) => i);
  const wurzel = (i) => { while (eltern[i] !== i) { eltern[i] = eltern[eltern[i]]; i = eltern[i]; } return i; };
  for (let i = 0; i < t.length; i += 3) {
    const a = wurzel(t[i]);
    for (let k = 1; k < 3; k++) { const b = wurzel(t[i + k]); if (a !== b) eltern[b] = a; }
  }
  const gruppen = new Map();
  for (let i = 0; i < t.length; i += 3) {
    const w = wurzel(t[i]);
    if (!gruppen.has(w)) gruppen.set(w, []);
    gruppen.get(w).push(i / 3);
  }
  return [...gruppen.values()];
}

const zahl = (v) => {
  const s = (Math.abs(v) < 1e-9 ? 0 : v).toFixed(4).replace(/0+$/, "");
  return s.endsWith(".") ? s : s.includes(".") ? s : s + ".";
};
const text = (s) => "'" + String(s).replace(/[^\x20-\x7e]/g, (c) => ({ ä: "ae", ö: "oe", ü: "ue", Ä: "Ae", Ö: "Oe", Ü: "Ue", ß: "ss" }[c] || "_")).replace(/'/g, "''") + "'";

// Dreiecke ohne Fläche (drei Punkte auf einer Linie) gibt es im Netz an
// einigen Stellen; im STL stört das nicht, im CAD wäre die Hülle dort
// offen. Darum wird das Nachbardreieck an der langen Kante am mittleren
// Punkt geteilt und das flache Dreieck weggelassen.
function ohneFlache(netz) {
  const P = netz.pos, T = Array.from(netz.tri);
  const p = (i) => [P[3 * i], P[3 * i + 1], P[3 * i + 2]];
  const flaeche = (a, b, c) => {
    const A = p(a), B = p(b), C = p(c);
    const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    return Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]);
  };
  const abst = (a, b) => { const A = p(a), B = p(b); return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]); };
  for (let runde = 0; runde < 5; runde++) {
    let geaendert = false;
    const kante = new Map();
    for (let i = 0; i < T.length; i += 3) if (T[i] >= 0) for (let k = 0; k < 3; k++) kante.set(T[i + k] + ">" + T[i + (k + 1) % 3], i);
    for (let i = 0; i < T.length; i += 3) {
      if (T[i] < 0) continue;
      const [a, b, c] = [T[i], T[i + 1], T[i + 2]];
      if (flaeche(a, b, c) > 1e-9) continue;
      // lange Kante (p→q) und Punkt m dazwischen
      const kanten = [[a, b, c], [b, c, a], [c, a, b]].sort((x, y) => abst(y[0], y[1]) - abst(x[0], x[1]));
      const [pp, q, m] = kanten[0];
      const j = kante.get(q + ">" + pp);
      if (j === undefined || T[j] < 0 || j === i) continue;
      const nb = [T[j], T[j + 1], T[j + 2]];
      const s = nb.indexOf(q);
      const r = nb[(s + 2) % 3];   // Nachbar in Reihenfolge q, p, r
      T[j] = q; T[j + 1] = m; T[j + 2] = r;
      T.push(m, pp, r);
      T[i] = T[i + 1] = T[i + 2] = -1;
      geaendert = true;
      break;   // Kantenliste neu aufbauen
    }
    if (!geaendert) break;
    runde--;   // so lange, bis kein flaches Dreieck mehr geteilt werden kann
    if (T.length > netz.tri.length * 2 + 3000) break;
  }
  return { pos: P, tri: T.filter((_, i) => T[i - (i % 3)] >= 0) };
}

// Dreiecke als Punktlisten ([[a, b, c], …], z. B. aus dem Einlagen
// Generator) zu einem Netz mit gemeinsamen Punkten (auf 0.0001 mm gerundet)
function trisZuNetz(tris) {
  const ids = new Map(), pos = [], tri = [];
  const id = (p) => {
    const k = p.map((v) => Math.round(v * 1e4)).join(",");
    let i = ids.get(k);
    if (i === undefined) { i = pos.length / 3; ids.set(k, i); pos.push(p[0], p[1], p[2]); }
    return i;
  };
  for (const [a, b, c] of tris) { const i = id(a), j = id(b), k = id(c); if (i !== j && j !== k && i !== k) tri.push(i, j, k); }
  return { pos, tri };
}

// netze: ein Netz oder eine Liste (z. B. Distanzstücke), name: Dateiname ohne Endung
function stepText(netze, name = "gridfinity") {
  const liste = Array.isArray(netze) ? netze : [netze];
  const z = [];
  let nr = 0;
  const e = (s) => { z.push("#" + (++nr) + "=" + s + ";"); return "#" + nr; };

  // Kopf mit Produkt, wie ihn CAD-Programme für AP214 erwarten
  const app = e("APPLICATION_CONTEXT('core data for automotive mechanical design processes')");
  e(`APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,${app})`);
  const pctx = e(`PRODUCT_CONTEXT('',${app},'mechanical')`);
  const prod = e(`PRODUCT(${text(name)},${text(name)},'',(${pctx}))`);
  const form = e(`PRODUCT_DEFINITION_FORMATION('','',${prod})`);
  const dctx = e(`PRODUCT_DEFINITION_CONTEXT('part definition',${app},'design')`);
  const pdef = e(`PRODUCT_DEFINITION('design','',${form},${dctx})`);
  const pds = e(`PRODUCT_DEFINITION_SHAPE('','',${pdef})`);
  const mm = e("(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.))");
  const rad = e("(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.))");
  const sr = e("(NAMED_UNIT(*)SI_UNIT($,.STERADIAN.)SOLID_ANGLE_UNIT())");
  const unsicher = e(`UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-04),${mm},'distance_accuracy_value','')`);
  const gctx = e(`(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((${unsicher}))GLOBAL_UNIT_ASSIGNED_CONTEXT((${mm},${rad},${sr}))REPRESENTATION_CONTEXT('',''))`);
  const ursprung = e("CARTESIAN_POINT('',(0.,0.,0.))");
  const ax = e(`AXIS2_PLACEMENT_3D('',${ursprung},${e("DIRECTION('',(0.,0.,1.))")},${e("DIRECTION('',(1.,0.,0.))")})`);

  const solids = [];
  let teilNr = 0;
  for (const roh of liste) {
    const netz = ohneFlache(roh);
    const P = netz.pos, T = netz.tri;
    for (const gruppe of koerper(netz)) {
      const punkt = new Map(), vertex = (i) => {
        if (!punkt.has(i)) {
          const cp = e(`CARTESIAN_POINT('',(${zahl(P[3 * i])},${zahl(P[3 * i + 1])},${zahl(P[3 * i + 2])}))`);
          punkt.set(i, { cp, vp: e(`VERTEX_POINT('',${cp})`) });
        }
        return punkt.get(i);
      };
      // jede Kante einmal, von kleinerer zu grösserer Nummer; die zweite
      // Fläche an derselben Kante nimmt sie in Gegenrichtung
      const kanten = new Map();
      const kante = (a, b) => {
        const k = a < b ? a + "_" + b : b + "_" + a;
        if (!kanten.has(k)) {
          const [u, v] = a < b ? [a, b] : [b, a];
          const A = vertex(u), B = vertex(v);
          const d = [P[3 * v] - P[3 * u], P[3 * v + 1] - P[3 * u + 1], P[3 * v + 2] - P[3 * u + 2]];
          const l = Math.hypot(...d) || 1;
          const linie = e(`LINE('',${A.cp},${e(`VECTOR('',${e(`DIRECTION('',(${d.map((x) => zahl(x / l)).join(",")}))`)},${zahl(l)})`)})`);
          kanten.set(k, e(`EDGE_CURVE('',${A.vp},${B.vp},${linie},.T.)`));
        }
        return e(`ORIENTED_EDGE('',*,*,${kanten.get(k)},${a < b ? ".T." : ".F."})`);
      };
      const flaechen = [];
      for (const f of gruppe) {
        const [a, b, c] = [T[3 * f], T[3 * f + 1], T[3 * f + 2]];
        const p = (i) => [P[3 * i], P[3 * i + 1], P[3 * i + 2]];
        const A = p(a), B = p(b), C = p(c);
        const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
        let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        const nl = Math.hypot(...n), ul = Math.hypot(...u);
        if (nl < 1e-12 || ul < 1e-12) continue;   // entartetes Dreieck ohne Fläche
        n = n.map((x) => x / nl);
        const loop = e(`EDGE_LOOP('',(${kante(a, b)},${kante(b, c)},${kante(c, a)}))`);
        const ebene = e(`PLANE('',${e(`AXIS2_PLACEMENT_3D('',${vertex(a).cp},${e(`DIRECTION('',(${n.map(zahl).join(",")}))`)},${e(`DIRECTION('',(${u.map((x) => zahl(x / ul)).join(",")}))`)})`)})`);
        flaechen.push(e(`ADVANCED_FACE('',(${e(`FACE_OUTER_BOUND('',${loop},.T.)`)}),${ebene},.T.)`));
      }
      if (flaechen.length < 4) continue;
      solids.push(e(`MANIFOLD_SOLID_BREP(${text("Koerper " + (++teilNr))},${e(`CLOSED_SHELL('',(${flaechen.join(",")}))`)})`));
    }
  }
  const darst = e(`ADVANCED_BREP_SHAPE_REPRESENTATION(${text(name)},(${[ax, ...solids].join(",")}),${gctx})`);
  const sdr = e(`SHAPE_DEFINITION_REPRESENTATION(${pds},${darst})`);
  void sdr;

  const zeit = new Date().toISOString().slice(0, 19);
  return [
    "ISO-10303-21;",
    "HEADER;",
    "FILE_DESCRIPTION(('Hofer Tool Gridfinity'),'2;1');",
    `FILE_NAME(${text(name + ".step")},'${zeit}',(''),(''),'Hofer Tool','Hofer Tool','');`,
    "FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));",
    "ENDSEC;",
    "DATA;",
    ...z,
    "ENDSEC;",
    "END-ISO-10303-21;",
    "",
  ].join("\n");
}

window.hoferStep = { stepText, trisZuNetz };
})();
