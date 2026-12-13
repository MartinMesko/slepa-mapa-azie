// Builds src/land.js: Natural Earth 50m land, projected the same way as the school worksheet
// (Lambert azimuthal equal-area centred on Asia), cropped to the worksheet's frame, simplified
// and delta-encoded.
//
//   npm install --no-save world-atlas@2.0.2 topojson-client@3.1.0 polygon-clipping@0.15.7
//   node tools/prep.cjs [dirWithNodeModules]
//
// Also writes src/rivers.js and cuts the worksheet's lakes out of the land (see tools/extract-water.cjs).
//
// The projection centre and the frame were fitted to a photo of the worksheet (92 % overlap).
const fs = require('fs');
const path = require('path');
const { createRequire } = require('module');
const root = path.resolve(__dirname, '..');
const req = createRequire(path.join(path.resolve(process.argv[2] || root), 'package.json'));
const topojson = req('topojson-client');
const pc = req('polygon-clipping');

const LON0 = 102.8, LAT0 = 36.5, K = 100;            // centre of the projection, map units per radian
const X0 = -104, X1 = 80, Y0 = -80, Y1 = 90;        // the worksheet's frame plus a small margin, in map units
const TOL = 0.025, Q = 50, MIN_AREA = 0.01;
const D = Math.PI / 180, sin0 = Math.sin(LAT0 * D), cos0 = Math.cos(LAT0 * D);
function proj(lon, lat) {
  const l = (lon - LON0) * D, p = lat * D, cp = Math.cos(p), sp = Math.sin(p), cl = Math.cos(l);
  const k = K * Math.sqrt(2 / Math.max(1e-9, 1 + sin0 * sp + cos0 * cp * cl));
  return [k * cp * Math.sin(l), k * (cos0 * sp - sin0 * cp * cl)];
}

const topo = req('world-atlas/land-50m.json');
const land = topojson.feature(topo, topo.objects.land);
let polys = [];
for (const f of land.features || [land]) {
  const g = f.geometry || f;
  if (g.type === 'Polygon') polys.push(g.coordinates); else if (g.type === 'MultiPolygon') polys.push(...g.coordinates);
}
console.log('input polygons', polys.length);

const bbox = ring => {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const [x, y] of ring) { if (x < a) a = x; if (x > c) c = x; if (y < b) b = y; if (y > d) d = y; }
  return [a, b, c, d];
};
// The projection is continuous everywhere except the single point opposite the centre (in the
// Pacific off Chile), so every land polygon stays a valid polygon and no date-line handling is needed.
polys = polys.map(p => p.map(r => r.map(([lon, lat]) => proj(lon, lat))));
const rect = [[[X0, Y0], [X1, Y0], [X1, Y1], [X0, Y1], [X0, Y0]]];
const near = polys.filter(p => { const [a, b, c, d] = bbox(p[0]); return c > X0 && a < X1 && d > Y0 && b < Y1; });
console.log('polygons touching the frame', near.length);

let out = [];
for (const p of near) {
  const [a, b, c, d] = bbox(p[0]);
  if (a >= X0 && c <= X1 && b >= Y0 && d <= Y1) { out.push(p); continue; }
  try { out.push(...pc.intersection([p], rect)); } catch (e) { console.log('clip failed', e.message, bbox(p[0])); }
}

// Lakes from the "Vodstvo" worksheet (Baikal, Balkhash, Issyk-Kul, Aral, Dead Sea) become holes in the land,
// so they show as water. The rivers go to src/rivers.js. Both come from tools/data/asia-water.json.
const water = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'asia-water.json'), 'utf8'));
const lakePolys = water.lakes.map(l => l.rings.map(r => r.map(([lon, lat]) => proj(lon, lat))));
out = pc.difference(out, lakePolys);
console.log('lakes cut out', lakePolys.length, '-> land polygons', out.length);

const area = r => { let s = 0; for (let i = 0, n = r.length, j = n - 1; i < n; j = i++) s += (r[j][0] - r[i][0]) * (r[j][1] + r[i][1]); return Math.abs(s / 2); };
function dp(pts, tol) {
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop();
    const [x1, y1] = pts[s], [x2, y2] = pts[e], dx = x2 - x1, dy = y2 - y1, len2 = dx * dx + dy * dy;
    let md = -1, mi = -1;
    for (let i = s + 1; i < e; i++) {
      const [x, y] = pts[i];
      const t = Math.max(0, Math.min(1, len2 ? ((x - x1) * dx + (y - y1) * dy) / len2 : 0));
      const d2 = (x - x1 - t * dx) ** 2 + (y - y1 - t * dy) ** 2;
      if (d2 > md) { md = d2; mi = i; }
    }
    if (md > tol * tol) { keep[mi] = 1; stack.push([s, mi], [mi, e]); }
  }
  return pts.filter((_, i) => keep[i]);
}
function simplifyRing(r) {
  const pts = r.slice();
  if (pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
  if (pts.length < 4) return null;
  let far = 0, fd = -1;
  for (let i = 1; i < pts.length; i++) { const d = (pts[i][0] - pts[0][0]) ** 2 + (pts[i][1] - pts[0][1]) ** 2; if (d > fd) { fd = d; far = i; } }
  const res = [...dp(pts.slice(0, far + 1), TOL).slice(0, -1), ...dp([...pts.slice(far), pts[0]], TOL).slice(0, -1)];
  const q = [];
  for (const [x, y] of res) {
    const X = Math.round((x - X0) * Q), Y = Math.round((y - Y0) * Q), l = q[q.length - 1];
    if (!l || l[0] !== X || l[1] !== Y) q.push([X, Y]);
  }
  if (q.length > 1 && q[0][0] === q[q.length - 1][0] && q[0][1] === q[q.length - 1][1]) q.pop();
  return q.length >= 3 ? q : null;
}

let npts = 0, dropped = 0;
const enc = [];
for (const p of out) {
  if (area(p[0]) < MIN_AREA) { dropped++; continue; }
  const rings = [];
  p.forEach((r, i) => {
    if (i > 0 && area(r) < 0.05) return;
    const s = simplifyRing(r);
    if (s) rings.push(s); else if (i === 0) rings.length = 0;
  });
  if (!rings.length || rings[0].length < 3) continue;
  enc.push(rings.map(r => {
    npts += r.length;
    const flat = []; let px = 0, py = 0;
    for (const [x, y] of r) { flat.push(x - px, y - py); px = x; py = y; }
    return flat;
  }));
}
enc.sort((a, b) => b[0].length - a[0].length);
// rivers: same projection, simplified, with the pin snapped to the river itself
const rivers = {};
let rpts = 0;
for (const [id, r] of Object.entries(water.rivers)) {
  const target = proj(r.pin[0], r.pin[1]);
  let pin = null, pd = Infinity;
  const lines = [];
  for (const line of r.lines) {
    const pts = line.map(([lon, lat]) => proj(lon, lat));
    for (const q of pts) { const d = (q[0] - target[0]) ** 2 + (q[1] - target[1]) ** 2; if (d < pd) { pd = d; pin = q; } }
    const qd = [];
    for (const [x, y] of dp(pts, 0.03)) {
      const X = Math.round((x - X0) * Q), Y = Math.round((y - Y0) * Q), l = qd[qd.length - 1];
      if (!l || l[0] !== X || l[1] !== Y) qd.push([X, Y]);
    }
    if (qd.length < 2) continue;
    rpts += qd.length;
    const flat = []; let px = 0, py = 0;
    for (const [x, y] of qd) { flat.push(x - px, y - py); px = x; py = y; }
    lines.push(flat);
  }
  if (Math.sqrt(pd) > 3) console.log('WARNING pin far from river', id, Math.sqrt(pd).toFixed(1));
  rivers[id] = { pin: [Math.round((pin[0] - X0) * Q), Math.round((pin[1] - Y0) * Q)], l: lines };
}
fs.writeFileSync(path.join(root, 'src/rivers.js'), `const RIVERS=${JSON.stringify(rivers)};\n`);
console.log('rivers', Object.keys(rivers).length, 'points', rpts, 'bytes', fs.statSync(path.join(root, 'src/rivers.js')).size);

const meta = { lon0: LON0, lat0: LAT0, k: K, x0: X0, x1: X1, y0: Y0, y1: Y1, q: Q };
const js = `const GEO=${JSON.stringify(meta)};\nconst LAND=${JSON.stringify(enc)};\n`;
fs.writeFileSync(path.join(root, 'src/land.js'), js);
console.log('polygons', enc.length, 'dropped small', dropped, 'points', npts, 'bytes', js.length);
