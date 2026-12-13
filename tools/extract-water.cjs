// One-off: pulls the rivers and lakes the worksheets use out of Natural Earth (50m) into
// tools/data/asia-water.json, so the map can be rebuilt without downloading Natural Earth again.
//   node tools/extract-water.cjs <dir with ne_50m_lakes.geojson, ne_50m_lakes_historic.geojson and ne_50m_rivers_lake_centerlines.geojson>
const fs = require('fs');
const path = require('path');
const dir = path.resolve(process.argv[2]);
const read = f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).features;

// item id -> Natural Earth feature names that make up the river, and where its pin should sit (lon, lat)
const RIVERS = {
  ob: { names: ['Ob'], pin: [73, 61] },
  jenisej: { names: ['Yenisey', 'Verkhniy Yenisey'], pin: [89, 62] },
  lena: { names: ['Lena'], pin: [126, 66] },
  amur: { names: ['Amur'], pin: [129.5, 49.5] },
  syrdarja: { names: ['Syr Darya'], pin: [65.5, 44.3] },
  amudarja: { names: ['Amu  Darya'], pin: [62, 40] },
  indus: { names: ['Indus'], pin: [70.5, 30] },
  ganga: { names: ['Ganges'], pin: [83, 25.5] },
  brahmaputra: { names: ['Brahmaputra', 'Dihang', 'Yarlung'], pin: [92.5, 26.6] },
  mekong: { names: ['Mekong', 'Lancang'], pin: [104.8, 15.5] },
  chuang: { names: ['Huang'], pin: [108, 40.5] },
  jang: { names: ['Chang Jiang', 'Yangtze', 'Jinsha', 'Tongtian'], pin: [111, 30.5] },
  cu: { names: ['Xi', 'Xun', 'Quan', 'Hongshui', 'Nanpan'], pin: [111.5, 23.3] },
  eufrat: { names: ['Euphrates', 'Firat', 'Shatt al Arab'], pin: [40, 35.6] },
  tigris: { names: ['Tigris', 'Dicle'], pin: [43.8, 34.6] }
};
const LAKES = ['Lake Baikal', 'Lake Balkhash', 'Issyk-Kul', 'Dead Sea'];
// The Aral Sea uses its older, larger outline (ne_50m_lakes_historic): that is the shape school maps show.

const r5 = v => Math.round(v * 1e4) / 1e4;
const rivers = {};
const feats = read('ne_50m_rivers_lake_centerlines.geojson');
for (const [id, cfg] of Object.entries(RIVERS)) {
  const lines = [];
  for (const f of feats) {
    if (!f.geometry || !cfg.names.includes(f.properties.name)) continue;
    const ls = f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates;
    for (const l of ls) if (l.length > 1) lines.push(l.map(p => [r5(p[0]), r5(p[1])]));
  }
  if (!lines.length) throw new Error('river not found: ' + id);
  rivers[id] = { pin: cfg.pin, lines };
}
const lakes = [];
for (const f of read('ne_50m_lakes.geojson')) {
  if (!LAKES.includes(f.properties.name)) continue;
  const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  for (const p of polys) lakes.push({ name: f.properties.name, rings: p.map(r => r.map(q => [r5(q[0]), r5(q[1])])) });
}
for (const f of read('ne_50m_lakes_historic.geojson')) {
  if (f.properties.name !== 'Aral Sea') continue;
  const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  for (const p of polys) lakes.push({ name: 'Aral Sea (historic)', rings: p.map(r => r.map(q => [r5(q[0]), r5(q[1])])) });
}
const out = path.join(__dirname, 'data', 'asia-water.json');
fs.writeFileSync(out, JSON.stringify({ source: 'Natural Earth 1:50m rivers_lake_centerlines, lakes and lakes_historic (public domain)', rivers, lakes }));
console.log('rivers', Object.keys(rivers).length, 'lake polygons', lakes.length, 'bytes', fs.statSync(out).size);
for (const [id, r] of Object.entries(rivers)) console.log(' ', id.padEnd(12), r.lines.length, 'lines', r.lines.reduce((s, l) => s + l.length, 0), 'pts');
