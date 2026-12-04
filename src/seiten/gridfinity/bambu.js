// =================================================================
//  GRIDFINITY: BAMBU-STUDIO-PROJEKT (seit 1.1071.0, Wunsch Patrick
//  4. Dezember 2026: „die Datei so machen, dass man sie direkt im Bambu
//  Studio öffnen und drucken kann“; Muster getestet: „hat so geklappt“)
//  Eine .3mf wie Bambu Studio sie selbst schreibt: Teile auf Druckplatten
//  verteilt, dazu das volle Profil (Drucker, Prozess, Filament) in
//  Metadata/project_settings.config. In Bambu Studio nur noch „Platte
//  slicen“ und „Drucken“.
//  Profil (Patrick): Düse 0,4, Bambu PLA Matte, X1 Carbon „0.28mm Extra
//  Draft“, H2D Pro „0.24mm Standard“, Wände/Schichten Standard, Infill so
//  sparsam wie möglich (Lightning 10 %), ohne Stützen. Die Werte in
//  bambu-profile.json sind aus den offiziellen Bambu-Profilen
//  (github.com/bambulab/BambuStudio, resources/profiles/BBL, Fassung
//  02.09.00.89) mit allen „inherits“ aufgelöst; geändert sind nur
//  sparse_infill_pattern/-density (in different_settings_to_system).
// =================================================================

// Bett und nutzbarer Bereich je Drucker (X1C: vorne links 18 × 28 mm
// gesperrt, darum nutzbar ab y = 30; H2D Pro: mittig, eine Düse)
export const BAMBU_BETT = {
  x1c: { w: 256, d: 256, x0: 2, y0: 30, a: 252, b: 224 },
  h2d: { w: 350, d: 320, x0: 14.5, y0: 2, a: 321, b: 316 },
};
const LUECKE = 5;

const uuid = (n) => "00000000-61cb-4c03-9d28-" + String(n).padStart(12, "0");
const z = (x) => Number(x.toFixed(4));
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const masse = (m) => [m.max[0] - m.min[0], m.max[1] - m.min[1]];

// Teile in Reihen auf Platten verteilen (grösste zuerst); passt ein Teil
// nirgends, bekommt es eine eigene Platte
export function aufPlatten(teile, bett) {
  const sortiert = teile.map((t, i) => ({ t, i, w: masse(t.netz)[0], d: masse(t.netz)[1] }))
    .sort((p, q) => q.d - p.d || q.w - p.w);
  const platten = [];
  let akt = null;
  for (const s of sortiert) {
    const neu = () => { akt = { reihen: [{ y: 0, h: s.d, x: 0, teile: [] }] }; platten.push(akt); };
    if (!akt) neu();
    let r = akt.reihen[akt.reihen.length - 1];
    if (r.teile.length && r.x + s.w > bett.a) {
      const y = r.y + r.h + LUECKE;
      if (y + s.d > bett.b) neu(); else akt.reihen.push({ y, h: s.d, x: 0, teile: [] });
      r = akt.reihen[akt.reihen.length - 1];
    }
    r.teile.push({ ...s, x: r.x, y: r.y });
    r.x += s.w + LUECKE;
  }
  // je Platte mittig im nutzbaren Bereich (zu grosse Teile: Mitte des Betts)
  return platten.map((p) => {
    const alle = p.reihen.flatMap((r) => r.teile);
    const W = Math.max(...alle.map((s) => s.x + s.w)), D = Math.max(...alle.map((s) => s.y + s.d));
    const ox = W <= bett.a ? bett.x0 + (bett.a - W) / 2 : (bett.w - W) / 2;
    const oy = D <= bett.b ? bett.y0 + (bett.b - D) / 2 : (bett.d - D) / 2;
    return alle.map((s) => ({ teil: s.t, cx: ox + s.x + s.w / 2, cy: oy + s.y + s.d / 2 }));
  });
}

// teile: [{name, netz}], drucker: "x1c" | "h2d"
export async function bambuProjekt({ teile, drucker, titel }) {
  const [{ zipSync, strToU8 }, profile] = await Promise.all([import("fflate"), import("./bambu-profile.json")]);
  const profil = (profile.default || profile)[drucker] || (profile.default || profile).x1c;
  const bett = BAMBU_BETT[drucker] || BAMBU_BETT.x1c;
  const platten = aufPlatten(teile, bett);
  const spalten = Math.ceil(Math.sqrt(platten.length));
  const objekte = [], dateien = {}, plattenXml = [];
  let id = 1;
  platten.forEach((liste, pi) => {
    // Bambu Studio legt Platte n versetzt neben die erste (Abstand 1/5 Bett)
    const px = (pi % spalten) * bett.w * 1.2, py = -Math.floor(pi / spalten) * bett.d * 1.2;
    const inst = [];
    for (const { teil, cx, cy } of liste) {
      const m = teil.netz, oid = id++, gid = id++;
      const mx = (m.min[0] + m.max[0]) / 2, my = (m.min[1] + m.max[1]) / 2;
      const v = [], tr = [];
      for (let i = 0; i < m.pos.length; i += 3) v.push(`<vertex x="${z(m.pos[i] - mx)}" y="${z(m.pos[i + 1] - my)}" z="${z(m.pos[i + 2] - m.min[2])}"/>`);
      for (let i = 0; i < m.tri.length; i += 3) tr.push(`<triangle v1="${m.tri[i]}" v2="${m.tri[i + 1]}" v3="${m.tri[i + 2]}"/>`);
      dateien[`3D/Objects/object_${oid}.model`] = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021" xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06" requiredextensions="p">
 <metadata name="BambuStudio:3mfVersion">1</metadata>
 <resources>
  <object id="${oid}" p:UUID="${uuid(oid)}" type="model">
   <mesh><vertices>${v.join("")}</vertices><triangles>${tr.join("")}</triangles></mesh>
  </object>
 </resources>
 <build/>
</model>`;
      objekte.push({ oid, gid, name: teil.name, tx: px + cx, ty: py + cy });
      inst.push(gid);
    }
    plattenXml.push(`  <plate>
    <metadata key="plater_id" value="${pi + 1}"/>
    <metadata key="plater_name" value=""/>
    <metadata key="locked" value="false"/>
${inst.map((g) => `    <model_instance>
      <metadata key="object_id" value="${g}"/>
      <metadata key="instance_id" value="0"/>
      <metadata key="identify_id" value="${g * 10}"/>
    </model_instance>`).join("\n")}
  </plate>`);
  });

  const kopf = `<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021" xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06" requiredextensions="p">`;
  const haupt = `<?xml version="1.0" encoding="UTF-8"?>
${kopf}
 <metadata name="Application">BambuStudio-02.04.00.70</metadata>
 <metadata name="BambuStudio:3mfVersion">1</metadata>
 <metadata name="Title">${esc(titel)}</metadata>
 <metadata name="Designer">HoferTool</metadata>
 <resources>
${objekte.map((o) => `  <object id="${o.gid}" p:UUID="${uuid(o.gid)}" type="model">
   <components><component p:path="/3D/Objects/object_${o.oid}.model" objectid="${o.oid}" p:UUID="${uuid(o.oid + 50000)}" transform="1 0 0 0 1 0 0 0 1 0 0 0"/></components>
  </object>`).join("\n")}
 </resources>
 <build p:UUID="${uuid(99999)}">
${objekte.map((o) => `  <item objectid="${o.gid}" p:UUID="${uuid(o.gid + 70000)}" transform="1 0 0 0 1 0 0 0 1 ${z(o.tx)} ${z(o.ty)} 0" printable="1"/>`).join("\n")}
 </build>
</model>`;
  const modell = `<?xml version="1.0" encoding="UTF-8"?>
<config>
${objekte.map((o) => `  <object id="${o.gid}">
    <metadata key="name" value="${esc(o.name)}"/>
    <metadata key="extruder" value="1"/>
    <part id="${o.oid}" subtype="normal_part">
      <metadata key="name" value="${esc(o.name)}"/>
      <metadata key="matrix" value="1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1"/>
    </part>
  </object>`).join("\n")}
${plattenXml.join("\n")}
</config>`;
  const rels3d = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${objekte.map((o, i) => ` <Relationship Target="/3D/Objects/object_${o.oid}.model" Id="rel-${i + 1}" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>`).join("\n")}
</Relationships>`;
  const typen = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
 <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
 <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
 <Default Extension="config" ContentType="text/xml"/>
</Types>`;
  const rels = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
 <Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>
</Relationships>`;
  const alle = {
    "[Content_Types].xml": typen, "_rels/.rels": rels, "3D/3dmodel.model": haupt,
    "3D/_rels/3dmodel.model.rels": rels3d, ...dateien,
    "Metadata/model_settings.config": modell,
    "Metadata/project_settings.config": JSON.stringify(profil, null, 4),
  };
  return { daten: zipSync(Object.fromEntries(Object.entries(alle).map(([k, v]) => [k, strToU8(v)]))), platten: platten.length, teile: objekte.length };
}

// =================================================================
//  SCHÄTZUNG FILAMENT UND DRUCKZEIT (seit 1.1074.0, Patrick wählte den
//  Vorschlag „Filamentverbrauch und Druckzeit“)
//  Das Netz besteht aus sich überlappenden Körpern; darum wird das Volumen
//  nicht einfach aufsummiert, sondern senkrecht abgetastet: je Rasterpunkt
//  ein Strahl nach oben, jede Fläche zählt beim Eintreten +1, beim Austreten
//  −1, Material ist, wo die Summe über 0 liegt (Vereinigung der Körper).
//  Grob: Wände und Böden der Gridfinity-Teile sind fast voll, Lightning-
//  Infill füllt kaum. Bambu Studio zeigt nach dem Slicen den genauen Wert.
// =================================================================
export function volumenVereinigt(m, schritt = 0.5) {
  const { pos, tri } = m;
  const x0 = m.min[0], y0 = m.min[1];
  const nx = Math.ceil((m.max[0] - x0) / schritt) + 1;
  const spalten = new Map();
  for (let f = 0; f < tri.length; f += 3) {
    const a = tri[f] * 3, b = tri[f + 1] * 3, c = tri[f + 2] * 3;
    const ax = pos[a], ay = pos[a + 1], az = pos[a + 2], bx = pos[b], by = pos[b + 1], bz = pos[b + 2], cx = pos[c], cy = pos[c + 1], cz = pos[c + 2];
    const flaeche = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(flaeche) < 1e-12) continue;
    const zeichen = flaeche > 0 ? -1 : 1;   // nach oben zeigend = Austritt
    const i0 = Math.max(0, Math.ceil((Math.min(ax, bx, cx) - x0) / schritt - 0.5)), i1 = Math.floor((Math.max(ax, bx, cx) - x0) / schritt - 0.5);
    const j0 = Math.max(0, Math.ceil((Math.min(ay, by, cy) - y0) / schritt - 0.5)), j1 = Math.floor((Math.max(ay, by, cy) - y0) / schritt - 0.5);
    for (let j = j0; j <= j1; j++) {
      const py = y0 + (j + 0.5) * schritt + 1.3e-4;
      for (let i = i0; i <= i1; i++) {
        const px = x0 + (i + 0.5) * schritt + 1.7e-4;
        const w1 = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / flaeche;
        const w2 = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / flaeche;
        const w3 = 1 - w1 - w2;
        if (w1 < 0 || w2 < 0 || w3 < 0) continue;
        const k = j * nx + i;
        let l = spalten.get(k); if (!l) { l = []; spalten.set(k, l); }
        l.push(w1 * az + w2 * bz + w3 * cz, zeichen);
      }
    }
  }
  // Spalten zu Würfelchen (schritt³): innen ja/nein
  const ny = Math.ceil((m.max[1] - y0) / schritt) + 1, nz = Math.ceil((m.max[2] - m.min[2]) / schritt) + 1, z0 = m.min[2];
  const voll = new Uint8Array(nx * ny * nz);
  let innen = 0;
  for (const [k, l] of spalten) {
    const p = [];
    for (let q = 0; q < l.length; q += 2) p.push([l[q], l[q + 1]]);
    p.sort((u, v) => u[0] - v[0]);
    let w = 0, ab = 0;
    for (const [z, s] of p) {
      if (w <= 0 && w + s > 0) ab = z;
      else if (w > 0 && w + s <= 0) {
        for (let c = Math.max(0, Math.ceil((ab - z0) / schritt - 0.5)); c < nz && z0 + (c + 0.5) * schritt < z; c++) { if (!voll[c * nx * ny + k]) { voll[c * nx * ny + k] = 1; innen++; } }
      }
      w += s;
    }
  }
  // Hülle: innen und höchstens RAND Würfelchen von aussen (Wände, Decke,
  // Boden werden voll gedruckt), der Rest ist Infill
  const RAND = 2, ebene = nx * ny;
  let huelle = 0;
  const leer = (i, j, c) => i < 0 || j < 0 || c < 0 || i >= nx || j >= ny || c >= nz || !voll[c * ebene + j * nx + i];
  for (let c = 0; c < nz; c++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    if (!voll[c * ebene + j * nx + i]) continue;
    let rand = false;
    for (let d = 1; d <= RAND && !rand; d++) rand = leer(i - d, j, c) || leer(i + d, j, c) || leer(i, j - d, c) || leer(i, j + d, c) || leer(i, j, c - d) || leer(i, j, c + d);
    if (rand) huelle++;
  }
  const w3 = schritt * schritt * schritt;
  return { innen: innen * w3, huelle: huelle * w3 };   // mm³
}

// Erfahrungswerte: mittlerer Durchsatz kleiner Teile (Beschleunigen,
// kurze Wege), Zeit je Schicht (Wechsel, Wischen), Vorbereitung je Platte
const DRUCK = {
  x1c: { schicht: 0.28, fluss: 9, proSchicht: 2.5, start: 300 },
  h2d: { schicht: 0.24, fluss: 11, proSchicht: 2.5, start: 360 },
};
const DICHTE = 1.32;
const INFILL = 0.1;   // Lightning 10 %   // Bambu PLA Matte, g/cm³ (aus dem Profil)
export function schaetzung(teile, drucker) {
  const d = DRUCK[drucker] || DRUCK.x1c, bett = BAMBU_BETT[drucker] || BAMBU_BETT.x1c;
  let vol = 0;
  const cache = new Map();
  for (const t of teile) {
    if (!cache.has(t.netz)) { const v = volumenVereinigt(t.netz); cache.set(t.netz, v.huelle + INFILL * (v.innen - v.huelle)); }
    vol += cache.get(t.netz);
  }
  const platten = aufPlatten(teile, bett);
  let sek = vol / d.fluss;
  for (const p of platten) {
    const h = Math.max(...p.map((x) => x.teil.netz.max[2] - x.teil.netz.min[2]));
    sek += d.start + Math.ceil(h / d.schicht) * d.proSchicht;
  }
  return { gramm: vol / 1000 * DICHTE, sekunden: sek, platten: platten.length, volumen: vol };
}
export function schaetzungText(s) {
  const g = s.gramm < 10 ? Math.round(s.gramm * 10) / 10 : Math.round(s.gramm);
  const min = Math.max(1, Math.round(s.sekunden / 60)), h = Math.floor(min / 60), m = min % 60;
  return `ca. ${String(g).replace(".", ",")} g PLA, ca. ${h ? h + " h " : ""}${m} min`;
}
