// =================================================================
//  GRIDFINITY: STEP-Datei als Einlage einer Box (seit 1.1184.0, Patrick:
//  „bei den Boxen, wo man Einlagen einfügen kann, eine Option, dass man
//  auch STEP-Dateien als Einlage einfügen kann“).
//  Der Körper aus dem CAD wird wie eine Einlage aus dem Einlagen Generator
//  mittig auf den Boden der Box gesetzt und mit ihr gedruckt. Die Datei
//  liegt in der Ablage „zeichnungen“ unter gridfinity/, damit das Projekt
//  an jedem Gerät wieder aufgeht. OpenCascade (wie bei HOFER2DTO3D) macht
//  daraus Dreiecke; geladen wird es erst, wenn eine STEP-Einlage da ist.
// =================================================================
import { stepLaden } from "../hofer2dto3d/stepLesen.js";

// Drehung in Vierteldrehungen um X, dann Y, dann Z (rechtshändig, ohne Spiegeln)
const dx = ([x, y, z]) => [x, -z, y], dy = ([x, y, z]) => [z, y, -x], dz = ([x, y, z]) => [-y, x, z];
function drehen(p, d) {
  for (let i = 0; i < (d[0] || 0); i++) p = dx(p);
  for (let i = 0; i < (d[1] || 0); i++) p = dy(p);
  for (let i = 0; i < (d[2] || 0); i++) p = dz(p);
  return p;
}

// Gibt { id, tris, W, H, T } wie die Einlagen des Generators: Punkte von 0
// bis W (x), 0 bis H (y) und 0 bis T (z); boxNetz setzt sie mittig ein.
export async function stepEinlageGeo(einl) {
  const r = await stepLaden(einl.url);
  const d = Array.isArray(einl.dreh) ? einl.dreh : [0, 0, 0];
  const tris = [];
  for (const m of r.meshes || []) {
    const P = m.attributes.position.array, I = m.index ? m.index.array : null;
    const n = I ? I.length : P.length / 3;
    const pt = (k) => drehen([P[3 * k], P[3 * k + 1], P[3 * k + 2]], d);
    for (let i = 0; i + 2 < n; i += 3) tris.push(I ? [pt(I[i]), pt(I[i + 1]), pt(I[i + 2])] : [pt(i), pt(i + 1), pt(i + 2)]);
  }
  if (!tris.length) throw new Error("Die STEP-Datei enthält keinen Körper");
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const t of tris) for (const p of t) for (let k = 0; k < 3; k++) { if (p[k] < min[k]) min[k] = p[k]; if (p[k] > max[k]) max[k] = p[k]; }
  for (const t of tris) for (const p of t) for (let k = 0; k < 3; k++) p[k] -= min[k];
  return { id: einl.id, tris, W: max[0] - min[0], H: max[1] - min[1], T: max[2] - min[2] };
}
