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
import {readFile, writeFile, mkdir, rm} from 'node:fs/promises';
import {bakeGI} from './showcase_gi.mjs';
import {embedImages} from './showcase_images.mjs';
import {arabicName, pickLevels, roomType, title} from './showcase_names.mjs';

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
// which levels are storeys, what they are called, and the plan texts that name a space (showcase_names.mjs)
const picked = new Map(pickLevels(ex.levels, cfg).map((p) => [p.level, p]));
const siteNames = new Set(cfg.site || []);
const out = {
  // with plan notes naming spaces, the Revit rooms do not cover the whole built-up area
  partialRooms: cfg.partialRooms ?? ex.levels.some((l) => (l.notes || []).length),
  project: {...ex.project, name: String(ex.project.name || '').replace(/\.rvt\b/ig, '').trim(), ...(cfg.project || {})}, // a model without a project name gives its file's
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
  const here = picked.get(L);
  if (here) {
    const counts = {};
    L.rooms.forEach((r) => { const k = r.name.trim().toLowerCase(); counts[k] = (counts[k] || 0) + 1; });
    const seen = {};
    out.levels.push({
      ...L,
      name: here.name, nameAr: here.nameAr,
      rooms: L.rooms.map((r) => {
        const k = r.name.trim().toLowerCase();
        const num = counts[k] > 1 && /bed/.test(k) ? ' ' + (seen[k] = (seen[k] || 0) + 1) : '';
        // a wash basin room is not a bathroom: keep it out of the bathroom count
        const type = r.typeSource === 'revit' ? r.type : roomTypes[k] || (/^wash(?:\s*(?:room|area))?(?:[\s-]*\d+)?$|^مغاسل$|^مغسلة$/.test(k) ? 'service' : roomType(r.name));
        return {...r, type, name: title(r.name.trim()) + num, nameAr: arabicName(r.name) + num};
      }),
      // plan text notes naming spaces that have no Revit room; the sheet title is not a space
      notes: here.labels.filter((t) => t.text.toLowerCase() !== String(ex.project.name || '').toLowerCase())
        .map((t) => ({x: t.x, y: t.y, name: title(t.text), nameAr: arabicName(t.text)}))
    });
  } else if (siteNames.has(L.name)) {
    out.site.push({elevation: L.elevation, height: L.height, walls: L.walls, slabs: L.slabs});
  }
}
let farAway = 0;
if (meshPath) {
  const mesh = JSON.parse(await readFile(meshPath, 'utf8'));
  if (Array.isArray(mesh.visibleFurniture)) {
    const visibleFurniture = new Set(mesh.visibleFurniture);
    out.furniture = out.furniture.filter((f) => visibleFurniture.has(f.id));
  }
  out.mesh = await packMesh(mesh, `${OUT}/${slug}.bin`, !!out.coveLed);
  out.mesh.file = `data/${slug}.bin`;
  // what the export could not take, for the check before the upload
  const info = mesh.info || {};
  out.exportInfo = {step: out.mesh.step, sectionBox: !!info.sectionBox, links: info.links || 0, skipped: (info.failed || 0) + (ex.skipped || []).length, lostImages: info.lostImages || [],
    skippedNames: info.failedNames || [], view: mesh.view || '', viewFrom: info.viewFrom || '', viewHid: info.viewHid || [], stillHidden: info.stillHidden || []};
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

// The house in the mesh's own axes and millimetres (x, height, -y): its rooms, labels and the slabs of its storeys.
function houseBounds() {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  const add = (x, y, r = 0) => { lo[0] = Math.min(lo[0], (x - r) * 1000); hi[0] = Math.max(hi[0], (x + r) * 1000); lo[2] = Math.min(lo[2], (-y - r) * 1000); hi[2] = Math.max(hi[2], (-y + r) * 1000); };
  const size = (p) => Math.abs(p.reduce((a, q, i) => { const r = p[(i + 1) % p.length]; return a + q[0] * r[1] - r[0] * q[1]; }, 0)) / 2;
  for (const L of out.levels) {
    for (const r of L.rooms) for (const q of r.poly) add(q[0], q[1]);
    for (const n of L.notes) add(n.x, n.y, 3);
    for (const s of L.slabs) if (size(s.poly) < 1500) for (const q of s.poly) add(q[0], q[1]); // larger is the site
    lo[1] = Math.min(lo[1], (L.elevation - 0.5) * 1000); hi[1] = Math.max(hi[1], (L.elevation + 4) * 1000);
  }
  return lo[0] < hi[0] && lo[2] < hi[2] ? {lo, hi} : null;
}

// Pack mesh buckets into one binary: per bucket, Int16 positions (quantised around a shared
// origin, identical vertices merged) followed by Uint16/Uint32 indices, 4-byte aligned.
async function packMesh(mesh, binPath, withGI) {
  // Render looks (Revit appearance). The image of a material named NQ... travels inside the model
  // file after the buckets (showcase_images.mjs), so it uploads and downloads with the villa.
  await rm(binPath.replace(/\.bin$/, '.tex'), {recursive: true, force: true}); // the old copy-beside folder
  const looks = [], lookIndex = new Map(), withImage = [];
  for (const [key, l] of Object.entries(mesh.looks || {})) {
    const look = {name: l.name, cls: l.cls, schema: l.schema, rgb: l.rgb, gloss: l.gloss, metal: l.metal};
    if (l.tex) withImage.push({look, path: l.tex, sx: l.sx, sy: l.sy});
    lookIndex.set(key, looks.length); looks.push(look);
  }
  const keys = Object.keys(mesh.buckets);
  // The same triangle twice in one place (a stair and its own flights, an element pasted over itself) flickers
  // and weighs double: kept once. Two faces that only touch look opposite ways and both stay.
  const seen = new Set();
  let doubled = 0;
  for (const k of keys) {
    if (/^(furn|leaf|door)/.test(k)) continue;
    const {p, i: idx} = mesh.buckets[k], keep = [];
    for (let t = 0; t < idx.length; t += 3) {
      const v = [0, 1, 2].map((j) => { const o = idx[t + j] * 3; return `${p[o]},${p[o + 1]},${p[o + 2]}`; });
      const s = v[0] < v[1] ? (v[0] < v[2] ? 0 : 2) : (v[1] < v[2] ? 1 : 2);
      const id = `${v[s]};${v[(s + 1) % 3]};${v[(s + 2) % 3]}`;
      if (seen.has(id)) { doubled++; continue; }
      if (seen.size < 8e6) seen.add(id); // a Set holds 16 million at most
      keep.push(idx[t], idx[t + 1], idx[t + 2]);
    }
    mesh.buckets[k].i = keep;
  }
  seen.clear();
  if (doubled) console.log(`doubled triangles dropped: ${doubled}`);
  let lo, hi;
  const measure = () => {
    lo = [Infinity, Infinity, Infinity]; hi = [-Infinity, -Infinity, -Infinity];
    for (const k of keys) {
      const {p, i: idx} = mesh.buckets[k];
      for (const v of idx) for (let a = 0; a < 3; a++) { const x = p[v * 3 + a]; if (x < lo[a]) lo[a] = x; if (x > hi[a]) hi[a] = x; }
    }
  };
  measure();
  // Points are stored on a grid as fine as the model's width allows (1 mm up to 64 m). Something forgotten far from
  // the house (villa 116: 245 m away) made it 5 mm, and thin parts lost their shape: past 2 mm, the
  // model is cut 60 m around the house (the street and the neighbours stay, the forgotten piece goes).
  const home = houseBounds();
  if (home && Math.max(...hi.map((v, a) => v - lo[a])) > 128000) {
    const far = 60000;
    for (const k of keys) {
      const {p, i: idx} = mesh.buckets[k], keep = [];
      const out4 = (v) => p[v * 3] < home.lo[0] - far || p[v * 3] > home.hi[0] + far || p[v * 3 + 2] < home.lo[2] - far || p[v * 3 + 2] > home.hi[2] + far;
      for (let t = 0; t < idx.length; t += 3) {
        if (!out4(idx[t]) && !out4(idx[t + 1]) && !out4(idx[t + 2])) { keep.push(idx[t], idx[t + 1], idx[t + 2]); continue; }
        farAway++;
        // a long site or road face is cut at the line, side by side (Sutherland-Hodgman)
        let poly = [0, 1, 2].map((j) => p.slice(idx[t + j] * 3, idx[t + j] * 3 + 3));
        for (const [a, s, at] of [[0, 1, home.lo[0] - far], [0, -1, home.hi[0] + far], [2, 1, home.lo[2] - far], [2, -1, home.hi[2] + far]]) {
          const next = [];
          poly.forEach((u, i) => {
            const w = poly[(i + 1) % poly.length], du = s * (u[a] - at), dw = s * (w[a] - at);
            if (du >= 0) next.push(u);
            if ((du >= 0) !== (dw >= 0)) { const f = du / (du - dw); next.push(u.map((c, q) => Math.round(c + (w[q] - c) * f))); }
          });
          poly = next;
        }
        if (poly.length < 3) continue;
        const base = p.length / 3;
        for (const u of poly) p.push(u[0], u[1], u[2]);
        for (let i = 1; i + 1 < poly.length; i++) keep.push(base, base + i, base + i + 1);
      }
      mesh.buckets[k].i = keep;
    }
    if (farAway) { console.log(`cut 60 m around the house: ${farAway} triangles`); measure(); }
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
    const g = bakeGI(mesh, {rays: 96, bounds: home || undefined});
    if (g) { gi = {off: push(g.bytes), n: g.n, o: g.o, s: g.s, scale: g.scale}; console.log(`bounce light: ${g.stats.probes} probes, ${g.stats.tris} triangles, ${(g.stats.totalMs / 1000).toFixed(0)} s`); }
  }
  // the materials' images (names starting NQ), each once, after the buckets and the bounce light
  const imgs = await embedImages(withImage, push);
  const bin = Buffer.concat(parts.map((u) => Buffer.from(u.buffer, u.byteOffset, u.byteLength)));
  await writeFile(binPath, bin);
  console.log(`wrote ${binPath} — ${buckets.length} buckets, ${(bin.length / 1048576).toFixed(1)} MB, step ${step} mm`);
  // origin is in viewer axes (x, z, -y), millimetres; the viewer re-centres it.
  // hinges: [x, y (m, model plan), sign (+1 = counter-clockwise seen from above), angle (rad)]
  console.log(`looks: ${looks.length}, material images (NQ...): ${imgs.images} (${(imgs.bytes / 1048576).toFixed(1)} MB)`);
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
