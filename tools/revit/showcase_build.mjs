// Turn a showcase_export.py result (JSON) into public/showcase/data/<slug>.js.
// Usage: node tools/revit/showcase_build.mjs export.json <slug> [config.json|-] [mesh.json] [outDir] [cove|revit]
// The last argument (or config "ceiling") is the ceiling the viewer opens with: revit = as modelled.
// Then [brand|nobrand] (or config "brand": false): nobrand = the link shows nothing of NITAQ.
// Then [curtains|nocurtains] (or config "curtains": false): nocurtains = the viewer adds no curtains.
// Then [coveled|nocoveled] (or config "coveLed": true): coveled = hidden warm LED along every ceiling step.
// Then [furn|nofurn] (or config "furnHidden": true): nofurn = the presentation opens with the furniture hidden.
// outDir defaults to public/showcase/data (the Revit button on an engineer's PC passes its own folder).
// mesh.json (from showcase_export_mesh.py) adds the real Revit geometry as
// public/showcase/data/<slug>.bin; the viewer then draws that instead of rebuilding walls.
// config.json (optional): { main: ["GR","1ST"], site: ["0"], levelNames: {GR:["Ground Floor","الطابق الأرضي"]},
//   project: { name, nameAr, location, locationAr, builtUp, plotArea, floors },
//   roomTypes: { "Office": "living", "Trophy Rm.": "majlis" }   room name → type, wins over the guess,
//   tour: [ { room: "Majlis", ar: "…", en: "…" }, { view: 0, ar: "…" } ]   the office's own guided tour }
// A type set in Revit (room parameter "NITAQ Type" or Department) wins over both.
import {readFile, writeFile, copyFile, mkdir, rm} from 'node:fs/promises';
import {extname} from 'node:path';
import {bakeGI} from './showcase_gi.mjs';

const [src, slug, cfgPath, meshPath, outArg, ceilArg, brandArg, curtainArg, coveArg, furnArg] = process.argv.slice(2);
const OUT = (outArg || 'public/showcase/data').replace(/[\\/]+$/, '');
await mkdir(OUT, {recursive: true});
if (!src || !/^[a-z0-9-]{1,60}$/.test(slug || '')) {
  console.error('usage: node tools/revit/showcase_build.mjs export.json <slug> [config.json]');
  process.exit(1);
}
const ex = JSON.parse(await readFile(src, 'utf8'));
// '-' (or nothing) means no config file: the defaults below name and pick the storeys.
const cfg = cfgPath && cfgPath !== '-' ? JSON.parse(await readFile(cfgPath, 'utf8')) : {};
// Common Revit level names → viewer names, used when the config does not name a level.
const STOREY = [
  [/^(b|basement|bsmt)\b/i, 'Basement', 'القبو'],
  [/^(gr|gf|g|ground)\b/i, 'Ground Floor', 'الطابق الأرضي'],
  [/^(1st|ff|first)\b/i, 'First Floor', 'الطابق الأول'],
  [/^(2nd|sf|second)\b/i, 'Second Floor', 'الطابق الثاني'],
  [/^(rf|roof)\b/i, 'Roof', 'السطح']
];
const storey = (name) => STOREY.find(([re]) => re.test(name.trim()));

// English → Arabic for common room names (matched on the normalised name).
const AR = {
  'bedroom': 'غرفة نوم', 'master bedroom': 'غرفة النوم الرئيسية', 'bath': 'حمام', 'toil': 'دورة مياه',
  'toilet': 'دورة مياه', 'toi.': 'دورة مياه', 'wash': 'مغسلة', 'dress': 'غرفة ملابس', 'majlis': 'المجلس',
  'living': 'المعيشة', 'family hall': 'صالة العائلة', 'dining': 'الطعام', 'kitchen': 'المطبخ',
  'pantry': 'تحضير', 'store': 'مخزن', 'laundry': 'غسيل', 'maid': 'غرفة الخادمة', 'office': 'مكتب',
  'lift': 'مصعد', 'lobby': 'بهو', 'entrance': 'المدخل', 'cctv. room': 'غرفة المراقبة', 'gym': 'نادي رياضي',
  'terrace': 'تراس', 'guest room': 'غرفة ضيوف', 'iron': 'كوي', 'trophy rm.': 'غرفة الجوائز',
  'dining / game': 'طعام / ألعاب', 'f. dress': 'ملابس', 'm. dress': 'ملابس', 'sitting': 'جلسة',
  'double hight': 'ارتفاع مزدوج', 'double height': 'ارتفاع مزدوج', 'roof': 'سطح'
};
const title = (s) => s.toLowerCase().replace(/(^|[\s/(-])([a-z])/g, (m, a, b) => a + b.toUpperCase());

const main = new Set(cfg.main || ex.levels.filter((l) => l.rooms.length || storey(l.name)).map((l) => l.name));
const siteNames = new Set(cfg.site || []);
const names = {...Object.fromEntries(ex.levels.filter((l) => storey(l.name)).map((l) => [l.name, storey(l.name).slice(1)])), ...(cfg.levelNames || {})};
const out = {
  // with plan notes naming spaces, the Revit rooms do not cover the whole built-up area
  partialRooms: cfg.partialRooms ?? ex.levels.some((l) => (l.notes || []).length),
  project: {...ex.project, ...(cfg.project || {})},
  levels: [],
  site: [],
  views: ex.views || [], // Revit perspective views: {name, eye:[x,y,z], dir:[x,y,z]} in metres
  // Furniture replacement metadata. Older exports omit kind.
  furniture: ex.furniture || []
};
if (brandArg === 'nobrand' || (!brandArg && cfg.brand === false)) out.brand = false; // chosen at export: no NITAQ logo, name or contact in this link
if (curtainArg === 'nocurtains' || (!curtainArg && cfg.curtains === false)) out.curtains = false; // chosen at export: no curtains at the windows
if (coveArg === 'coveled' || (!coveArg && cfg.coveLed === true)) out.coveLed = true; // chosen at export: hidden LED glow along the ceiling steps
if (furnArg === 'nofurn' || (!furnArg && cfg.furnHidden === true)) out.furnHidden = true; // chosen at export: the presentation opens without the furniture (the visitor's button still shows it)
if ((ceilArg || cfg.ceiling) === 'revit') out.ceiling = 'revit'; // chosen at export (the Revit button): the viewer opens on the ceiling as modelled
if (Array.isArray(cfg.tour) && cfg.tour.length) out.tour = cfg.tour.filter((t) => t && (Number.isInteger(t.view) || typeof t.room === 'string'))
  .map((t) => ({...(Number.isInteger(t.view) ? {view: t.view} : {room: t.room}), ...(t.ar ? {ar: String(t.ar)} : {}), ...(t.en ? {en: String(t.en)} : {})}));
const TYPES = new Set(['wet', 'bedroom', 'majlis', 'kitchen', 'dining', 'living', 'service', 'terrace', 'hall']);
const roomTypes = Object.fromEntries(Object.entries(cfg.roomTypes || {}).filter(([, v]) => TYPES.has(v)).map(([k, v]) => [k.trim().toLowerCase(), v]));
for (const L of ex.levels) {
  const n = names[L.name];
  if (main.has(L.name)) {
    const counts = {};
    L.rooms.forEach((r) => { const k = r.name.trim().toLowerCase(); counts[k] = (counts[k] || 0) + 1; });
    const seen = {};
    out.levels.push({
      ...L,
      name: n ? n[0] : L.name, nameAr: n ? n[1] : L.name,
      rooms: L.rooms.map((r) => {
        const k = r.name.trim().toLowerCase();
        const num = counts[k] > 1 && /bed/.test(k) ? ' ' + (seen[k] = (seen[k] || 0) + 1) : '';
        // a wash basin room is not a bathroom: keep it out of the bathroom count
        const type = r.typeSource === 'revit' ? r.type : roomTypes[k] || (/^wash$/.test(k) ? 'service' : r.type);
        return {...r, type, name: title(r.name.trim()) + num, nameAr: (AR[k] || title(r.name.trim())) + num};
      }),
      // plan text notes naming spaces that have no Revit room; the sheet title is not a space
      notes: (L.notes || []).filter((t) => t.text.toLowerCase() !== String(ex.project.name || '').toLowerCase())
        .map((t) => ({x: t.x, y: t.y, name: title(t.text), nameAr: AR[t.text.toLowerCase()] || title(t.text)}))
    });
  } else if (siteNames.has(L.name)) {
    out.site.push({elevation: L.elevation, height: L.height, walls: L.walls, slabs: L.slabs});
  }
}
if (meshPath) {
  const mesh = JSON.parse(await readFile(meshPath, 'utf8'));
  if (Array.isArray(mesh.visibleFurniture)) {
    const visibleFurniture = new Set(mesh.visibleFurniture);
    out.furniture = out.furniture.filter((f) => visibleFurniture.has(f.id));
  }
  out.mesh = await packMesh(mesh, `${OUT}/${slug}.bin`, !!out.coveLed);
  out.mesh.file = `data/${slug}.bin`;
  // The real geometry replaces the rebuilt walls and site; rooms and slabs stay for labels and bounds.
  out.levels.forEach((L) => {
    L.doorOpenings = (L.walls || []).flatMap((wall) => {
      const dx = wall.b[0] - wall.a[0], dy = wall.b[1] - wall.a[1], length = Math.hypot(dx, dy);
      if (length < 0.1) return [];
      const point = (t) => [wall.a[0] + t * dx / length, wall.a[1] + t * dy / length].map((n) => Math.round(n * 1000) / 1000);
      return (wall.openings || []).filter((o) => o.type === 'door' && o.w > 0.35)
        .map((o) => [point(o.at - o.w / 2), point(o.at + o.w / 2)]);
    });
    delete L.walls;
  });
  delete out.site;
}

// Pack mesh buckets into one binary: per bucket, Int16 positions (quantised around a shared
// origin, identical vertices merged) followed by Uint16/Uint32 indices, 4-byte aligned.
async function packMesh(mesh, binPath, withGI) {
  // Render looks (Revit appearance): textures are copied next to the data as <slug>.tex/<n>.<ext>.
  const texDir = binPath.replace(/\.bin$/, '.tex');
  await rm(texDir, {recursive: true, force: true});
  const looks = [], lookIndex = new Map(), texIndex = new Map();
  for (const [key, l] of Object.entries(mesh.looks || {})) {
    const look = {name: l.name, cls: l.cls, schema: l.schema, rgb: l.rgb, gloss: l.gloss, metal: l.metal};
    if (l.tex) {
      if (!texIndex.has(l.tex)) {
        const file = `${texIndex.size}${extname(l.tex).toLowerCase()}`;
        try {
          await mkdir(texDir, {recursive: true});
          await copyFile(l.tex, `${texDir}/${file}`);
          texIndex.set(l.tex, file);
        } catch { texIndex.set(l.tex, null); }
      }
      const file = texIndex.get(l.tex);
      if (file) Object.assign(look, {tex: `${texDir.split('/').pop()}/${file}`, sx: l.sx, sy: l.sy});
    }
    lookIndex.set(key, looks.length); looks.push(look);
  }
  const keys = Object.keys(mesh.buckets);
  let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const k of keys) {
    const p = mesh.buckets[k].p;
    for (let i = 0; i < p.length; i++) { const a = i % 3; if (p[i] < lo[a]) lo[a] = p[i]; if (p[i] > hi[a]) hi[a] = p[i]; }
  }
  const origin = lo.map((v, a) => Math.round((v + hi[a]) / 2));
  const half = Math.max(...hi.map((v, a) => v - origin[a]), ...lo.map((v, a) => origin[a] - v));
  const step = Math.max(1, Math.ceil(half / 32000)); // millimetres per unit
  const parts = [], buckets = [];
  let offset = 0;
  const push = (typed) => {
    const bytes = new Uint8Array(typed.buffer, typed.byteOffset, typed.byteLength);
    const pad = (4 - (bytes.length % 4)) % 4;
    parts.push(bytes); if (pad) parts.push(new Uint8Array(pad));
    const at = offset; offset += bytes.length + pad; return at;
  };
  for (const k of keys) {
    const [grpKey, rgb, transp, lookKey] = k.split('|');
    // 'leaf:<door>:<hinge>' buckets are door leaves that the viewer swings open
    const [grp, door, hinge] = grpKey.split(':');
    const {p, i: idx} = mesh.buckets[k];
    const map = new Map(), pos = [], remap = new Int32Array(p.length / 3);
    for (let v = 0; v < p.length / 3; v++) {
      const q = [0, 1, 2].map((a) => Math.round((p[v * 3 + a] - origin[a]) / step));
      const key = q.join(',');
      let n = map.get(key);
      if (n === undefined) { n = pos.length / 3; map.set(key, n); pos.push(...q); }
      remap[v] = n;
    }
    const tris = [];
    for (let t = 0; t < idx.length; t += 3) {
      const a = remap[idx[t]], b = remap[idx[t + 1]], c = remap[idx[t + 2]];
      if (a !== b && b !== c && a !== c) tris.push(a, b, c); // drop triangles collapsed by quantising
    }
    if (!tris.length) continue;
    const wide = pos.length / 3 > 65535;
    buckets.push({
      grp, ...(grp === 'leaf' ? {door: +door, hinge: +hinge} : {}),
      ...(grp === 'furn' && door ? {elem: +door, ...(hinge === 'fixture' ? {fixture: true} : {}),
        ...(['casework', 'equipment'].includes(hinge) ? {sourceCategory: hinge} : {})} : {}),
      ...(lookKey && lookIndex.has(lookKey) ? {look: lookIndex.get(lookKey)} : {}), color: '#' + rgb.split(',').map((n) => (+n).toString(16).padStart(2, '0')).join(''),
      opacity: Math.round(100 - +transp) / 100,
      pos: push(Int16Array.from(pos)), verts: pos.length / 3,
      idx: push(wide ? Uint32Array.from(tris) : Uint16Array.from(tris)), count: tris.length, wide
    });
  }
  // the warm LED look also bakes the bounce light (showcase_gi.mjs), appended after the buckets
  let gi = null;
  if (withGI) {
    const g = bakeGI(mesh, {rays: 96});
    if (g) { gi = {off: push(g.bytes), n: g.n, o: g.o, s: g.s, scale: g.scale}; console.log(`bounce light: ${g.stats.probes} probes, ${g.stats.tris} triangles, ${(g.stats.totalMs / 1000).toFixed(0)} s`); }
  }
  const bin = Buffer.concat(parts.map((u) => Buffer.from(u.buffer, u.byteOffset, u.byteLength)));
  await writeFile(binPath, bin);
  console.log(`wrote ${binPath} — ${buckets.length} buckets, ${(bin.length / 1048576).toFixed(1)} MB, step ${step} mm`);
  // origin is in viewer axes (x, z, -y), millimetres; the viewer re-centres it.
  // hinges: [x, y (m, model plan), sign (+1 = counter-clockwise seen from above), angle (rad)]
  console.log(`looks: ${looks.length}, textures copied: ${[...texIndex.values()].filter(Boolean).length}`);
  return {origin, step, bytes: bin.length, buckets, doors: (mesh.doors || []).map((d) => d.hinges), looks, ...(gi ? {gi} : {}),
    ...(mesh.fixtureCategories ? {fixtureCategories: true} : {}),
    ...(mesh.furnitureCategories ? {furnitureCategories: true} : {})};
}

const body = `/* NITAQ Showcase — ${out.project.name} (${out.project.ref || slug}).
   Generated from Revit by tools/revit/showcase_export.py + showcase_build.mjs. Do not edit by hand. */
window.NITAQ_SHOWCASE = ${JSON.stringify(out)};
`;
await mkdir(OUT, {recursive: true});
await writeFile(`${OUT}/${slug}.js`, body);
console.log(`wrote ${OUT}/${slug}.js — levels: ${out.levels.map((l) => `${l.name} (${l.rooms.length} rooms)`).join(', ')}; site: ${out.site ? out.site.length : "replaced by mesh"}`);
