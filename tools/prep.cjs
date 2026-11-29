// Crops Natural Earth 50m land to Asia, projects to Mercator, simplifies, and
// writes a compact delta-encoded JS constant. Usage: node prep.cjs <geoDir> <outFile>
const fs = require('fs');
const path = require('path');
const { createRequire } = require('module');
const geoDir = path.resolve(process.argv[2]);
const outFile = path.resolve(process.argv[3]);
const req = createRequire(path.join(geoDir, 'package.json'));
const topojson = req('topojson-client');
const pc = req('polygon-clipping');

const LON0 = 24, LON1 = 194, LAT0 = -11.5, LAT1 = 82;
const D = Math.PI / 180;
const merc = lat => Math.log(Math.tan(Math.PI / 4 + (Math.max(-85, Math.min(85, lat)) * D) / 2)) / D;
const Y0 = merc(LAT0), Y1 = merc(LAT1);
const TOL = 0.022, Q = 50, MIN_AREA = 0.012;

const topo = JSON.parse(fs.readFileSync(path.join(geoDir, 'node_modules/world-atlas/land-50m.json'), 'utf8'));
const land = topojson.feature(topo, topo.objects.land);
let polys = [];
for (const f of land.features || [land]) {
  const g = f.geometry || f;
  if (g.type === 'Polygon') polys.push(g.coordinates);
  else if (g.type === 'MultiPolygon') polys.push(...g.coordinates);
}
console.log('input polygons', polys.length);

const bbox = ring => {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const [x, y] of ring) { if (x < a) a = x; if (x > c) c = x; if (y < b) b = y; if (y > d) d = y; }
  return [a, b, c, d];
};

// unwrap rings that cross the antimeridian, then bring every polygon into lon -30..330
const unwrap = r => { let px = r[0][0]; return r.map(([x, y], i) => { if (i) { while (x - px > 180) x -= 360; while (x - px < -180) x += 360; } px = x; return [x, y]; }); };
polys = polys.map(p => {
  const outer = unwrap(p[0]);
  let [a, , c] = bbox(outer); let mid = (a + c) / 2, shift = 0;
  while (mid + shift < -30) shift += 360; while (mid + shift >= 330) shift -= 360;
  mid += shift;
  return p.map((r, i) => {
    let u = i ? unwrap(r) : outer, s = shift;
    if (i) { const [ha, , hc] = bbox(u); const hm = (ha + hc) / 2; s = Math.round((mid - hm) / 360) * 360; }
    return u.map(([x, y]) => [x + s, merc(y)]);
  });
});

const rect = [[[LON0, Y0], [LON1, Y0], [LON1, Y1], [LON0, Y1], [LON0, Y0]]];
const near = polys.filter(p => { const [a, b, c, d] = bbox(p[0]); return c > LON0 && a < LON1 && d > Y0 && b < Y1; });
console.log('polygons touching window', near.length);
const rest = near, merged = [];

let out = [];
for (const p of [...rest, ...merged]) {
  const [a, b, c, d] = bbox(p[0]);
  if (a >= LON0 && c <= LON1 && b >= Y0 && d <= Y1) { out.push(p); continue; }
  try { out.push(...pc.intersection([p], rect)); }
  catch (e) { console.log('clip failed', e.message, bbox(p[0])); }
}

const area = r => { let s = 0; for (let i = 0, n = r.length, j = n - 1; i < n; j = i++) s += (r[j][0] - r[i][0]) * (r[j][1] + r[i][1]); return Math.abs(s / 2); };
function dp(pts, tol) {
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop();
    const [x1, y1] = pts[s], [x2, y2] = pts[e];
    const dx = x2 - x1, dy = y2 - y1, len2 = dx * dx + dy * dy;
    let md = -1, mi = -1;
    for (let i = s + 1; i < e; i++) {
      const [x, y] = pts[i];
      let t = len2 ? ((x - x1) * dx + (y - y1) * dy) / len2 : 0;
      t = Math.max(0, Math.min(1, t));
      const d2 = (x - x1 - t * dx) ** 2 + (y - y1 - t * dy) ** 2;
      if (d2 > md) { md = d2; mi = i; }
    }
    if (md > tol * tol) { keep[mi] = 1; stack.push([s, mi], [mi, e]); }
  }
  return pts.filter((_, i) => keep[i]);
}
function simplifyRing(r) {
  let pts = r.slice();
  if (pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
  if (pts.length < 4) return null;
  // split the closed ring at its two most distant-ish anchor points
  let far = 0, fd = -1;
  for (let i = 1; i < pts.length; i++) { const d = (pts[i][0] - pts[0][0]) ** 2 + (pts[i][1] - pts[0][1]) ** 2; if (d > fd) { fd = d; far = i; } }
  const a = dp(pts.slice(0, far + 1), TOL), b = dp([...pts.slice(far), pts[0]], TOL);
  let res = [...a.slice(0, -1), ...b.slice(0, -1)];
  // quantise + dedupe
  const q = [];
  for (const [x, y] of res) {
    const X = Math.round((x - LON0) * Q), Y = Math.round((y - Y0) * Q);
    const l = q[q.length - 1];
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
const meta = { lon0: LON0, lon1: LON1, y0: +Y0.toFixed(4), y1: +Y1.toFixed(4), q: Q };
const js = `const GEO=${JSON.stringify(meta)};\nconst LAND=${JSON.stringify(enc)};\n`;
fs.writeFileSync(outFile, js);
console.log('polygons', enc.length, 'dropped small', dropped, 'points', npts, 'bytes', js.length, 'largest ring', enc[0][0].length / 2, 'holes in largest', enc[0].length - 1);
