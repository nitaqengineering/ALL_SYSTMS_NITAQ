import { existsSync } from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {readVilla} from '../tools/revit/showcase_publish.mjs';

const viewer = await readFile(new URL('../public/showcase/showcase.js', import.meta.url), 'utf8');
const entry = await readFile(new URL('../public/showcase/index.html', import.meta.url), 'utf8');
const viewerVersion = createHash('sha256').update(viewer.replace(/\r\n/g, '\n')).digest('hex').slice(0, 16);
assert.equal(entry.match(/var viewerSrc = 'showcase\.js\?v=([a-f0-9]{16})'/)?.[1], viewerVersion,
  'Update viewerSrc in showcase/index.html when showcase.js changes');
assert.equal((entry.match(/load\(viewerSrc\)/g) || []).length, 2, 'Both cloud and local previews use the versioned viewer');

const source = (name, next) => {
  const start = viewer.indexOf('  function ' + name + '(');
  const end = viewer.indexOf('  function ' + next + '(', start + 1);
  assert.ok(start >= 0 && end > start, name);
  return viewer.slice(start, end);
};

const upToPlan = (name) => { // a function up to the floor-plan furniture section that follows it
  const start = viewer.indexOf('  function ' + name + '('), end = viewer.indexOf('  /* ---------- Furniture from the floor plan', start);
  assert.ok(start >= 0 && end > start, name);
  return viewer.slice(start, end);
};
const classification = new Function(
  source('diningChairCount', 'revitChairFinish') + upToPlan('redressKind') +
  '\nreturn {diningChairCount, keepsRevitChair, keepsRevitDesk, redressKind};'
)();
for (const name of ['Table Lamp', 'Chair Rail', 'TV Bracket', 'Olive Vase', 'Bamboo Screen', 'Bunk Bed', 'Sofa Bed']) {
  assert.equal(classification.redressKind({name}), '', name);
}
assert.equal(classification.redressKind({name: 'Bedside Table'}), 'table');
assert.equal(classification.redressKind({name: 'Dining_Table (8 Chairs)'}), 'dining');
const alternateDining = 'Furniture_Table_Dining_w-Chairs_Rectangular 2000x1000x750mm_w-6_Seats';
assert.equal(classification.redressKind({name: alternateDining}), 'dining');
assert.equal(classification.diningChairCount(alternateDining), 6);
assert.equal(classification.diningChairCount('Dining Table (8 Chairs)'), 8);
assert.ok(classification.keepsRevitDesk({name: 'Study Table with 2 Chairs'}));
assert.ok(classification.keepsRevitChair({name: 'كرسي مكتب', kind: 'chair'}));
assert.equal(classification.redressKind({name: 'Lounge Sofa'}), 'seat');
const pottedPlantStyle = new Function(source('pottedPlantStyle', 'buildPottedPlant') +
  '\nreturn pottedPlantStyle;')();
const potted = {name: 'Concrete Vase with Rubber Plant', bb: [1, 2, 0, 1.42, 2.41, 0.79]};
assert.equal(pottedPlantStyle(potted), 'rubber');
assert.equal(pottedPlantStyle({name: 'Foliage Ceramic Vase', bb: [0, 0, 0, 1.32, 1.31, 1.35]}), 'ceramic');
assert.equal(pottedPlantStyle({name: 'Cyclant Leaves Glass Vase', bb: [0, 0, 0, 1.08, 1.08, 0.86]}), 'glass');
assert.equal(pottedPlantStyle({...potted, kind: 'desk'}), '');
assert.equal(pottedPlantStyle({...potted, name: 'Concrete Vase'}), '');
assert.equal(pottedPlantStyle({...potted, bb: [0, 0, 0, 0.15, 0.15, 0.79]}), '');
assert.equal(pottedPlantStyle({...potted, bb: [0, 0, 0, 0.42, NaN, 0.79]}), '');
// 4067's pots carry no element geometry: the stand-in must not wait for a Revit mesh
assert.match(viewer, /var plantStyle = !kind && pottedPlantStyle\(f\);/, 'potted plants are built from their box even without Revit geometry');
assert.match(viewer, /if \(elemGroups\[f\.id\]\) elemGroups\[f\.id\]\.userData\.replaced = true;/, 'a Revit pot mesh, when there is one, hides behind the stand-in');
// load time: bathroom probes cast against a local copy of nearby triangles, not whole-level buckets
assert.match(viewer, /hosts = localProxy\(mirrorHosts, ctrW, 3\.2\)/, 'mirror edges are probed on nearby triangles only');
assert.match(viewer, /nearWalls = localProxy\(walls,/, 'the vanity reach is probed on nearby walls only');
assert.match(viewer, /new Float64Array\(n \* 3\)/, 'loose triangles are read once in world space for every level');

const visibleWood = new Function(source('nameKind', 'colourKind') + '\nreturn isVisibleWood;')();
assert.ok(visibleWood({name: 'WOOD10'}));
assert.ok(visibleWood({name: 'Aluminium_ADEC_RusticOak', cls: 'Metal'}));
assert.equal(visibleWood({name: '1 wood', cls: 'Glass'}), false);
assert.equal(visibleWood({name: 'Painted wood', cls: 'Wood'}), false);

const furniture = new Function('MESH', 'nameKind', source('kitchenSourceRole', 'furnParts') + '\nreturn kitchenSourceRole;');
const nameKind = (look) => look.cls === 'Wood' ? 'wood' : '';
const legacy = furniture({}, nameKind);
assert.equal(legacy({}, {name: 'Wood-front Refrigerator', cls: 'Wood'}), 'device');
assert.equal(legacy({}, {name: 'Quartz Sink', cls: 'Stone'}), 'device');
assert.equal(legacy({}, {name: 'Oak Cabinet', cls: 'Wood'}), 'cabinet');
const modern = furniture({furnitureCategories: true}, nameKind);
assert.equal(modern({}, {name: 'Oak Table', cls: 'Wood'}), 'device');
assert.equal(modern({fixture: true}, {name: 'Porcelain'}), 'device');
assert.equal(modern({sourceCategory: 'equipment'}, {name: 'Oak Panel', cls: 'Wood'}), 'device');
assert.equal(modern({sourceCategory: 'casework'}, {name: 'Quartz Worktop'}), 'counter');
const isMirrorMaterial = new Function(source('isMirrorMaterial', 'dressWetAndKitchen') +
  '\nreturn isMirrorMaterial;')();
assert.equal(isMirrorMaterial({name: 'Clear Shower Glass'}), false);
assert.equal(isMirrorMaterial({name: 'Bathroom Window Glass'}), false);
assert.equal(isMirrorMaterial({name: 'Mirror_Glass'}), true);
assert.equal(isMirrorMaterial({name: 'مرآة'}), true);
const clearDoor = new Function(source('kitchenDoorClearance', 'buildKitchen') + '\nreturn kitchenDoorClearance;')();
assert.equal(clearDoor(0.50, -0.75, 1, Math.PI / 2, true), true, 'outward swing still needs approach space');
assert.equal(clearDoor(0.50, 0.85, 1, 0, true), true, 'static door requires approach space');
assert.equal(clearDoor(0.50, 1.05, 1, 0, true), false, 'front clearance has a finite depth');
assert.equal(clearDoor(1.25, 0.4, 1, 0, true), false, 'clearance does not remove cabinets past the jamb');
const paintedWall = new Function(source('isPaleWallFinish', 'lightCeilings') +
  '\nreturn isPaleWallFinish;')();
assert.ok(paintedWall({name: 'Brick, Common', cls: 'Masonry'}, '#fcfcfc'));
assert.ok(paintedWall({name: 'Brick, Common(1)', cls: 'Masonry'}, '#ebebe9'));
assert.equal(paintedWall({name: 'Brick, Common', cls: 'Masonry'}, '#a0523d'), false);
assert.equal(paintedWall({name: 'Limestone', cls: 'Stone'}, '#f2eadd'), false);

const skirtSpans = new Function(source('supportedSkirtSpans', 'buildSkirting') +
  '\nreturn supportedSkirtSpans;')();
assert.deepEqual(skirtSpans(1.8, () => false), []);
assert.deepEqual(skirtSpans(1.8, () => true), [[0, 1]]);
assert.deepEqual(skirtSpans(1.8, t => t < 0.3 || t > 0.7), [[0, 0.3], [0.7, 1]]);

const woodSettings = viewer.match(/  var HONEY_OAK = .*?;/)[0];
const readWoodMaterial = new Function('rmat', 'debugParams', woodSettings + source('woodMaterial', 'M') +
  '\nreturn woodMaterial;');
const materialStub = (kind, lightness, color, roughness, texture, scale) => ({kind, color, roughness, texture, scale});
const woodMaterial = readWoodMaterial(materialStub, new URLSearchParams());
const oakBoards = woodMaterial(false), oakFrames = woodMaterial(true);
assert.deepEqual(oakBoards, {kind: 'honeyOak', color: '#A98158', roughness: 0.42, texture: 'wood', scale: 0.5});
assert.deepEqual(oakFrames, {...oakBoards, texture: 'woodV'});
assert.equal(readWoodMaterial(materialStub, new URLSearchParams('oak=dark'))(true).color, '#60452C');

const dir = await mkdtemp(join(tmpdir(), 'nitaq-furniture-check-'));
try {
  const doc = join(dir, 'revit.json'), mesh = join(dir, 'mesh.json');
  const triangle = {p: [0, 0, 0, 300, 0, 0, 0, 0, 300], i: [0, 1, 2]};
  await writeFile(doc, JSON.stringify({project: {name: 'Synthetic'}, furniture: [], levels: [{
    name: 'Ground', elevation: 0, height: 3, rooms: [], slabs: [],
    walls: [{a: [0, 0], b: [6, 0], openings: [
      {type: 'door', at: 2, w: 0.9}, {type: 'window', at: 4.5, w: 1.2}
    ]}]
  }]}));
  await writeFile(mesh, JSON.stringify({fixtureCategories: true, furnitureCategories: true, buckets: {
    'furn:21:fixture|200,200,200|0|': triangle,
    'furn:22:equipment|200,200,200|0|': triangle,
    'furn:23:casework|200,200,200|0|': triangle
  }}));
  execFileSync(process.execPath, ['tools/revit/showcase_build.mjs', doc, 'furniture-test', '-', mesh, dir]);
  const {data} = await readVilla('furniture-test', dir);
  const exported = data.mesh;
  assert.deepEqual(data.levels[0].doorOpenings, [[[1.55, 0], [2.45, 0]]]);
  assert.ok(exported.fixtureCategories && exported.furnitureCategories);
  assert.deepEqual(exported.buckets.map(({elem, fixture, sourceCategory}) => [elem, fixture, sourceCategory]), [
    [21, true, undefined], [22, undefined, 'equipment'], [23, undefined, 'casework']
  ]);
} finally {
  await rm(dir, {recursive: true, force: true});
}

// Furniture from the floor plan: the band helpers place every piece against the right wall.
const plan = new Function(source('rectHit', 'planSections') + '\nreturn {rectHit, bandRect, alongDepth};')();
const room = {u0: -2, u1: 3, v0: -1, v1: 3};
for (const side of [0, 1, 2, 3]) {
  const band = plan.bandRect(room, side, 0.5, 1.5, 0, 0.42);
  const centre = [(band.u0 + band.u1) / 2, (band.v0 + band.v1) / 2];
  const [along, depth] = plan.alongDepth(room, side, centre[0], centre[1]);
  assert.ok(Math.abs(along - 1) < 1e-9 && Math.abs(depth - 0.21) < 1e-9, 'band on side ' + side + ' sits against that wall');
}
assert.ok(plan.rectHit({u0: 0, u1: 1, v0: 0, v1: 1}, {u0: 0.9, u1: 2, v0: 0.5, v1: 2}, 0.02));
assert.ok(!plan.rectHit({u0: 0, u1: 1, v0: 0, v1: 1}, {u0: 1, u1: 2, v0: 0, v1: 1}, 0.02), 'touching pieces do not clash');
assert.match(viewer, /function planHeadFlush\(/, 'beds from the plan are checked against the real wall');

// Open areas that Revit only labels: the label decides the kind of space.
const zones = new Function(source('zoneType', 'planZones') + '\nreturn {zoneType};')();
assert.equal(zones.zoneType('Living Area'), 'living');
assert.equal(zones.zoneType('Dining / Game'), 'dining');
assert.equal(zones.zoneType('المجلس'), 'majlis');
assert.equal(zones.zoneType('Entrance المدخل'), '');
// Dining from the plan: the table fits the space with 1.1 m all round, every chair faces it.
const dining = new Function(source('rectHit', 'planSections') + source('planDining', 'planAxis') + '\nreturn {planDining};')();
const set = dining.planDining({R: {u0: 0, u1: 4.5, v0: 0, v1: 4}, blocked: []});
assert.equal(set.chairs.length, 8, '2.3 m table: three a side and one at each end');
for (const c of set.chairs) {
  const t = set.table, tu = Math.max(t.u0, Math.min(t.u1, c.u)) - c.u, tv = Math.max(t.v0, Math.min(t.v1, c.v)) - c.v, L = Math.hypot(tu, tv);
  assert.ok(L > 0 && (tu * c.fu + tv * c.fv) / L > 0.99, 'chair faces the table');
}
assert.equal(dining.planDining({R: {u0: 0, u1: 4.5, v0: 0, v1: 4}, blocked: [{u0: 0, u1: 4.5, v0: 0, v1: 1.2}]}), null, 'no table across a door zone');

// Furniture exported without an element is judged by its footprint and heights, not by a name.
const footprint = new Function('var CELL = 0.04;\n' + viewer.slice(viewer.indexOf('  function cellsWhere('), viewer.indexOf('  function median(')) +
  source('occRect', 'puffyGeo') + source('idlessKind', 'furnishIdless') + '\nreturn {idlessKind};')();
const heights = (du, dv, fn) => { // a height map du x dv m; fn(u, v) gives the height at a cell
  const nu = Math.round(du / 0.04), nv = Math.round(dv / 0.04), H = new Float32Array(nu * nv);
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) H[i * nv + j] = fn((i + 0.5) * 0.04, (j + 0.5) * 0.04);
  return {H, nu, nv, u0: 0, v0: 0, u1: du, v1: dv};
};
assert.equal(footprint.idlessKind(heights(2.1, 1.8, (u) => u < 0.08 ? 1.1 : 0.55)), 'bed');
assert.equal(footprint.idlessKind(heights(2.0, 0.85, (u, v) => v > 0.65 ? 0.8 : 0.45)), 'seat', 'a daybed with a back');
assert.equal(footprint.idlessKind(heights(0.6, 0.6, () => 0.45)), 'table', 'a side table');
assert.equal(footprint.idlessKind(heights(1.44, 0.48, () => 0.75)), '', 'a desk or console stays as drawn');
assert.equal(footprint.idlessKind(heights(0.42, 0.41, (u, v) => Math.hypot(u - 0.21, v - 0.2) < 0.2 ? 0.79 : -1)), '', 'a vase stays');
assert.equal(footprint.idlessKind(heights(2.0, 0.45, () => 0.5)), '', 'a low TV console is not a coffee table');
assert.equal(footprint.idlessKind(heights(1.2, 0.7, () => 0.42)), 'table', 'a coffee table');
// living rooms and majlis join bedrooms; a big seat-height piece outside a bedroom is a sectional, not a bed
assert.match(source('idlessKind', 'planFinishLoose'), /IDLESS_ROOMS\[r\.type\]/);
assert.match(source('idlessKind', 'planFinishLoose'), /kind === 'bed' && room !== 'bedroom'/);
assert.match(source('furnishIdless', 'planFinishLoose'), /GC = 0\.05/, 'pieces a few cm apart stay apart');
// NITAQ catalogue pieces (?cat=on only): console, sideboard, media unit, bench, read from the footprint
const cases = new Function('var CELL = 0.04;\n' + viewer.slice(viewer.indexOf('  function cellsWhere('), viewer.indexOf('  function median(')) +
  source('occRect', 'puffyGeo') + source('caseKind', 'closedness') + '\nreturn {caseKind};')();
const closed = (m, c) => Object.assign(m, {closed: c});
assert.equal(cases.caseKind(closed(heights(1.24, 0.4, () => 0.8), 0.15), 'living'), 'console');
assert.equal(cases.caseKind(closed(heights(2.68, 0.64, () => 0.79), 0.98), 'living'), 'sideboard');
assert.equal(cases.caseKind(closed(heights(2.4, 0.45, () => 0.48), 1), 'living'), 'media');
assert.equal(cases.caseKind(closed(heights(1.4, 0.45, () => 0.45), 0.9), 'bedroom'), 'bench');
assert.equal(cases.caseKind(closed(heights(1.44, 0.48, () => 0.75), 0.81), 'bedroom'), '', 'a desk at 75 cm stays as drawn');
assert.equal(cases.caseKind(closed(heights(2.6, 0.64, () => 0.15), 1.09), 'bedroom'), '', 'a low platform is no case');
assert.equal(cases.caseKind(closed(heights(2.68, 0.64, () => 0.79), 0.3), 'living'), '', 'an open piece is no sideboard');
assert.match(viewer, /var CAT_ON = !\/\[\?&\]cat=off/, 'catalogue pieces on by default; ?cat=off compares');
assert.match(source('furnishIdless', 'planFinishLoose'), /without a wall behind/, 'a sideboard or media unit needs a wall behind it');
assert.match(source('furnishIdless', 'planFinishLoose'), /kind !== 'bench' && kind !== 'console'/, 'a console may stand free (on a rug, behind a sofa)');
// seating-area tables: nesting sets step down from 42 cm, a small table by a bed is its nightstand
const tablePlanOf = new Function('D', 'redressKind', source('tablePlan', 'buildPlant') + '\nreturn tablePlan;');
const tp = tablePlanOf({furniture: [
  {id: 1, kind: 'table', bb: [0, 0, 0.75, 1.17, 1.17, 1.5]}, {id: 2, kind: 'table', bb: [0.6, 0.6, 0.75, 1.33, 1.33, 1.35]},
  {id: 3, kind: 'table', bb: [10, 0, 0, 10.4, 0.4, 0.4]}, {id: 4, kind: 'bed', bb: [10.45, 0, 0, 12.25, 2.1, 1.1]},
  {id: 5, kind: 'table', bb: [20, 0, 0, 20.5, 0.5, 0.5]}]}, (f) => f.kind)();
assert.deepEqual([tp[1].h, +tp[2].h.toFixed(2), tp[2].nested], [0.42, 0.36, true], 'a 75 cm nesting set becomes a 42 cm coffee table with the next one 6 cm lower');
assert.equal(tp[3].night, true, 'a small table beside a bed is its nightstand');
assert.ok(!tp[5].night && tp[5].h === 0.5, 'a side table on its own keeps its height up to 55 cm');
assert.match(await readFile(new URL('../tools/revit/showcase_export_mesh.py', import.meta.url), 'utf8'), /isinstance\(e, DB\.ModelText\)/, 'the exporter skips Revit model text');
assert.match(source('furnishIdless', 'planFinishLoose'), /hidden \(model text\)/, 'model text already exported is hidden');
// NITAQ Furniture Library: the approved sofa board, as GLB (LOD0 within the 15-25k budget, a lighter LOD1), indexed and carded
const furnDir = new URL('../public/showcase/furniture/', import.meta.url);
const library = JSON.parse(await readFile(new URL('index.json', furnDir), 'utf8'));
const catalog = JSON.parse(await readFile(new URL('catalog.json', furnDir), 'utf8'));
const eight = (fam) => ['001', '002', '003', '004', '005', '006', '007', '008'].map((n) => fam + n);
assert.deepEqual(library.items.map((i) => i.code), [...eight('NQ-SOF-'), ...eight('NQ-CHR-'), ...eight('NQ-TBL-'),
  'NQ-BED-001', 'NQ-BED-002', 'NQ-BED-003', 'NQ-BED-004', 'NQ-STO-001', 'NQ-STO-002', 'NQ-STO-003', 'NQ-STO-004', ...eight('NQ-KIT-')],
  'the approved sofa, chair, table, bedroom and kitchen boards');
const boxOnly = new Set(['NQ-STO-001', 'NQ-KIT-001', 'NQ-KIT-002']); // plain boxes: nothing to simplify, LOD1 is LOD0
for (const item of library.items) {
  const card = catalog[item.code], meta = JSON.parse(await readFile(new URL(item.path + 'metadata.json', furnDir), 'utf8'));
  assert.ok(card && meta.code === item.code, item.code + ' is in the catalog with its card');
  assert.ok(meta.lod['model.glb'].triangles <= 25000 && (boxOnly.has(item.code) ? meta.lod['lod1.glb'].triangles === meta.lod['model.glb'].triangles : meta.lod['lod1.glb'].triangles < meta.lod['model.glb'].triangles), item.code + ' triangle budget');
  for (const file of [card.file, card.lod1]) {
    const glb = await readFile(new URL(file, furnDir));
    assert.equal(glb.toString('latin1', 0, 4), 'glTF', file);
    const doc = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)));
    assert.deepEqual(doc.materials.map((m) => m.name).sort(), [...card.materialSlots].sort(), file + ' material slots');
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    doc.meshes[0].primitives.forEach((p) => { const a = doc.accessors[p.attributes.POSITION]; a.min.forEach((v, i) => { lo[i] = Math.min(lo[i], v); hi[i] = Math.max(hi[i], a.max[i]); }); });
    assert.ok(lo[1] > -0.003 && lo[2] > -0.003 && Math.abs(lo[0] + hi[0]) < 0.03, file + ': floor pivot at the centre of the rear edge, +Z forward');
    const ext = [hi[0] - lo[0], hi[2], hi[1]]; // inside the card (the viewer refuses a model 5 mm past it), and close to it
    assert.ok(ext.every((v, i) => v <= card.bounds[i] + 0.005 && v >= card.bounds[i] - 0.04), file + ' fits its card bounds');
  }
}
assert.ok(catalog['NQ-SOF-003'].mainDepth && catalog['NQ-SOF-003'].returnWidth, 'the sectional carries its L shape');
assert.match(viewer, /SOFA_STRAIGHT = .*'NQ-SOF-001';/, 'a standalone sofa takes a library design');
assert.match(viewer, /\[\['sofa', SOFA_STRAIGHT\], \['sectional', 'sectional'\]\]/, 'connected seating keeps its earlier look (the L its pilot sectional)');
assert.match(viewer, /if \(mt\.room === 'majlis'\) return seatMajlis\(F, G, mt\);/, 'the majlis keeps its own seating');
assert.match(viewer, /fetch\(new URL\('catalog\.json', pilotDir\), \{ cache: 'no-cache' \}\)/, 'a library update reaches returning visitors');
assert.match(viewer, /ARMCHAIR_LIVING = libParam\('armchair', .*'NQ-CHR-001'\), ARMCHAIR_BED = 'NQ-CHR-003'/, 'a single armchair takes the library chair for its room');
assert.match(viewer, /DINING_CHAIR = libParam\('chair', .*'NQ-CHR-006'\)/, 'dining chairs take the upholstered library chair (the user changed it from 004 on 2026-12-04)');
assert.match(source('chairAt', 'buildChair'), /furniturePilot\.jobs\.push\(\{ target: C0, body: C, chair:/, 'each dining chair is a body the library chair can replace');
assert.match(viewer, /job\.seat\.armchair = false, job\.connected = true/, 'an armchair touching another seat is connected seating and keeps its look');
assert.match(source('tableAt', 'softTopGeo'), /furniturePilot\.jobs\.push\(\{ target: G, body: T, box: \{ code: tcode/, 'each table is a body the library table can replace');
assert.match(source('buildNightstand', 'tablePlan'), /code: 'NQ-TBL-007'/, 'a nightstand takes the library bedside table, its back to the wall');
// Bedroom board 04: the bed design follows the Revit bed width, the frame as wide as the drawn bed
for (const code of ['NQ-BED-001', 'NQ-BED-002', 'NQ-BED-003', 'NQ-BED-004']) {
  const m = catalog[code].mattress;
  assert.ok(m && m[0] < catalog[code].bounds[0] && m[1] <= catalog[code].bounds[1], code + ' carries its mattress inside the frame');
}
const beds = new Function('libParam', 'pilotScale', "var BED_KING = 'NQ-BED-001';\n" + source('bedCode', 'bedPilotPlan') + source('bedPilotPlan', 'seatPilotPlans').split('  var PILOT_LOD1')[0] +
  '\nreturn {bedCode, bedPilotPlan};')((k, re, d) => d, () => null);
assert.deepEqual([1.84, 1.6, 0.92].map(beds.bedCode), ['NQ-BED-001', 'NQ-BED-003', 'NQ-BED-004'], 'king, queen, single by width');
const single = beds.bedPilotPlan({size: [0.92, 1.84, 0.91]}, catalog);
assert.equal(single.key, 'NQ-BED-004');
assert.ok(Math.abs(single.scale[0] * catalog['NQ-BED-004'].bounds[0] - (0.92 + 0.16)) < 1e-9, 'the frame is as wide as the drawn bed, clear of the nightstands');
const king = beds.bedPilotPlan({size: [1.84, 2.16, 1.17]}, catalog);
assert.ok(king.scale[0] * catalog['NQ-BED-001'].bounds[0] <= 1.84 + 0.16 + 1e-9, 'a king frame no wider than the drawn bed');
assert.equal(beds.bedPilotPlan({size: [0.92, 1.2, 0.91]}, catalog), null, 'a bed far shorter than the design keeps its Revit look');
assert.match(viewer, /if \(W >= 0\.8 && best > 0\.6\)/, 'single beds reach the library too');
assert.match(viewer, /fitBedsToStands\(\); dressStands\(\); floorCullReset\(\); mergeFurniture\(true\); pilot\.status = 'ready'/, 'every library bed is narrowed clear of its nightstands once all models are in');
assert.match(source('fitBedsToStands', 'loadFurniturePilot'), /s0 >= 0\.8 \* p\.scale\[0\]/, 'a bed narrows to 0.8 of its fit at most');
assert.match(viewer, /bedClash: bedClash }/, 'the audit reports any bed that still runs into a nightstand');
// Kitchen board 05: oak fronts without handles, travertine on the wall runs, Calacatta on a real island, enamel range, plaster hood
const kitchen = source('buildKitchen', 'supportedSkirtSpans');
assert.match(kitchen, /kitchenPreset !== 'classic'/, '?kitchen=classic shows the earlier lacquer kitchen');
assert.match(kitchen, /oakFronts = KS && kitchenPreset !== 'white'/, '?kitchen=white changes the cabinet finish only');
assert.match(kitchen, /if \(KS\) return box\(G, groove/, 'base fronts get a finger groove, no bar handle');
assert.match(kitchen, /if \(!KS\) handle\(G, x2/, 'uppers open with a push');
assert.match(kitchen, /var topMat = island \? quartz : wallTop;/, 'one worktop on every run');
assert.match(kitchen, /f\.island && Lr >= 1\.2 && !wallAt\(/, 'a module boxed in by the range is no island');
assert.match(kitchen, /a square module may turn/, 'a misread run still faces its doors into the room');
assert.ok(!/KX\.travertine/.test(kitchen) && /function closeRanges\(runs\)/.test(kitchen) && /box\(hood, liftSt/.test(kitchen), 'no stone behind the range, no slot beside it, a brushed steel hood (owner, 2026-12-26)');
assert.match(kitchen, /part\.mesh\.material = steel; part\.mesh\.userData\.appliance = 'fridge'/, 'the fridge stays steel');
for (const kind of ['enamel', 'steel', 'glass']) assert.match(source('libMaterials', 'placePilotModel'), new RegExp("f\\.kind === '" + kind + "'"), 'library finish ' + kind);
assert.match(source('libMaterials', 'placePilotModel'), /rmat\('libBoucle'[\s\S]*rmat\('libFabric'/, 'catalogue fabrics keep their board colour under every finish scheme');
// Plan 2026-12 load/phone pass: curtains test only furniture near the ray; plain boxes where a rounding never shows
assert.match(viewer, /if \(furnBlocked\(so, hd, 0\.85\)\) blk\+\+/, 'the curtain test casts only against furniture whose box meets the ray');
assert.match(viewer, /set\[0\] === hard \? new THREE\.BoxGeometry\(1, 1, 1\) : rboxGeo\(1, 1, 1, set\[2\], 3\)/, 'books and boxes are plain boxes, folded clothes a light rounded box');
assert.match(viewer, /a rounding of 2\.5 mm or less[\s\S]{0,200}if \(r <= 0\.0025\) return/, 'a rounding too small to see costs a plain box');
assert.match(viewer, /leafGeo = PILOT_LOD1 \? new THREE\.SphereGeometry\(1, 4, 2\) : new THREE\.SphereGeometry\(1, 6, 4\)/, 'olive leaves lighter on phones only');
// Static parts merged per material (4067 on a phone: 837-896 draw calls in a room -> 546-604)
assert.match(viewer, /mergeStatic\(doorDetail, 6\)/, 'door frames and hinges merge per material in 6 m cells');
assert.match(viewer, /timed\('mergeFurniture', function \(\) \{ mergeFurniture\(\); \}\)/, 'built furniture merges once it is all built');
assert.match(viewer, /fitBedsToStands\(\); dressStands\(\); floorCullReset\(\); mergeFurniture\(true\); pilot\.status = 'ready'/, 'library models merge after they are placed and fitted, with every floor shown');
const mergeSrc = source('mergeable', 'rboxGeo');
assert.match(mergeSrc, /m\.onBeforeRender !== plainHook/, 'mirrors (own render hook) keep their mesh');
assert.match(mergeSrc, /m\.material\.transparent/, 'glass keeps its own mesh and sort order');
assert.match(mergeSrc, /!m\.visible/, 'a hidden part is never merged into view');
assert.match(mergeSrc, /!a\[n\]\.normalized/, 'packed attributes are not merged (r128 reads them raw)');
assert.match(mergeSrc, /k !== 'merged'/, 'a tagged part keeps its mesh; a merged one may merge again');
// Phones walking one floor do not draw the other floors' furniture (owner's choice, 2026-12-12)
const cull = source('levelOfY', 'furnitureReport');
assert.match(cull, /var want = PILOT_LOD1 && S\.walk && meshReady \? levelOfY\(W\.floor\) : -1;/, 'phones in walk mode only; desktop and orbit draw every floor');
assert.match(cull, /if \(m\.visible\) \{ m\.visible = false; floorHidden\.push\(m\); \}/, 'only meshes hidden here are shown again');
assert.match(cull, /b\.max\.y - b\.min\.y > 3\.2\) return/, 'a piece taller than a storey is always drawn');
assert.match(viewer, /for \(var a = o\.parent; a !== G; a = a\.parent\) if \(!a\.visible\) return/, 'a part of a hidden sub-group is never moved into view');
assert.match(viewer, /function applyRealFurniture\(\) \{\s*floorCullReset\(\);/, 'furniture toggles start from what is really shown');
assert.match(viewer, /\r?\n    floorCull\(\);\r?\n    perfWatch\(dt\);/, 'checked every frame (cheap: only acts when the floor changes)');
// Kitchen views still over 400 on phones (4067 424, 116 458 -> 317, 351)
assert.match(viewer, /\[realGroup, kitchenGroup\]\.forEach\(function \(root\) \{/, 'built kitchen runs merge like furniture');
assert.match(viewer, /leafPivots\.forEach\(function \(lf\) \{ mergeStatic\(lf\.inner, 0\); \}\)/, 'a leaf\'s roses and levers merge (they swing as one)');
assert.match(cull, /leafPivots\.forEach\(function \(lf\) \{ piece\(lf\.inner\); \}\)/, 'door leaves of other floors are hidden on phones too');
assert.match(cull, /if \(G\.userData\.level != null\) \{[^\n]*out\.push\(\{ li: G\.userData\.level/, 'furniture merged per floor is culled by its floor');
const across = source('mergeFurniture', 'levelOfY');
assert.match(across, /bx\.max\.y - bx\.min\.y > 3\.2\) return/, 'only pieces within one storey merge across pieces');
assert.match(across, /L\.userData\.level = li/, 'one merged group per floor');
assert.match(across, /mv\.push\(o\);[\s\S]{0,80}mv\.forEach/, 'parts are collected before they move (no edits while traversing)');
assert.match(across, /a !== realGroup; a = a\.parent\) if \(!a\.visible\) return/, 'a part of a hidden group is never merged into view');
// Uppers where the Revit model left them out (owner, 2026-12-12): only where nothing of the model is in the way
assert.match(viewer, /if \(MESH\.furnitureCategories && upperTaken\(G, x - wm \/ 2 \+ 0\.02, x \+ wm \/ 2 - 0\.02, zb, zb \+ 0\.33\)\) return false;/, 'model uppers, hoods and tall units keep their place');
assert.match(viewer, /cook: part\.role === 'device' && \/hob\|cook\|range\|stove\|oven\|hood\|extract\/i/, 'never over the cooker');
assert.match(viewer, /if \(o\.cook\) return o\.b\.max\.x > ub\.min\.x && o\.b\.min\.x < ub\.max\.x && o\.b\.max\.z > ub\.min\.z && o\.b\.min\.z < ub\.max\.z;/, 'a cooker blocks the whole height above it');
assert.doesNotMatch(viewer, /if \(MESH\.furnitureCategories \|\| f\.island \|\| windowAtModule\) return false;/, 'a categories export no longer drops every upper');
// Photo materials (owner, 2026-12-12): CC0 scans replace the drawn patterns in place, matched to their tones
for (const f of ['marble-floor', 'marble-tops', 'travertine', 'oak', 'linen', 'leather', 'plaster']) assert.ok(existsSync(new URL(`../public/showcase/textures/${f}.jpg`, import.meta.url)), `textures/${f}.jpg ships`);
assert.ok(existsSync(new URL('../public/showcase/textures/LICENSE.md', import.meta.url)), 'the textures keep their licence note');
assert.match(viewer, /if \(PHOTO\[kind\]\) photoUpgrade\(t, PHOTO\[kind\]\);/, 'furniture and wall patterns take the photo in the same texture');
assert.match(viewer, /if \(draw === floorMarble\) photoUpgrade\(t, PHOTO\.floorMarble\);/, 'the floor marble too');
assert.match(viewer, /var N = PILOT_LOD1 \? 512 : 1024/, 'phones take half the size');
assert.match(viewer, /target\[i\] \/ Math\.max\(1, m\[i\]\)/, 'each photo is brought to the drawn pattern\'s average colour');
assert.match(viewer, /im\.onerror = function \(\) \{[^}]*ok\(null\); \}/, 'a missing photo leaves the drawn pattern');
// Relief and real plants (owner, 2026-12-26)
for (const f of ['carpet', 'carpet-relief', 'linen-relief', 'leather-relief', 'marble-tops-relief', 'oak-relief', 'plaster-relief']) assert.ok(existsSync(new URL(`../public/showcase/textures/${f}.jpg`, import.meta.url)), `textures/${f}.jpg ships`);
for (const c of ['PH-PL02', 'PH-PL03', 'PH-PL04']) for (const f of ['model', 'lod1']) assert.ok(existsSync(new URL(`../public/showcase/furniture/real/${c}/${f}.glb`, import.meta.url)), `${c}/${f}.glb ships`);
assert.match(viewer, /RELIEF_ON === null \? PILOT_LOD1 : !RELIEF_ON/, 'phones skip the relief');
assert.match(viewer, /\.catch\(function \(e\) \{ console\.warn\('showcase plant '[^\n]*olive\(\)/, 'a plant that does not load leaves the drawn olive');
assert.match(viewer, /plantFit\(G, parts\.rim/, 'no leaf goes through a wall');
// Room light (owner, 2026-12-12): walking by day, a cube picture of the room is the environment
assert.match(viewer, /if \(MESH\) roomProbe\(dt\);/, 'the room light runs every frame');
assert.match(viewer, /function probeWanted\(\) \{ return MESH && S\.walk && !S\.night && meshReady && debugParams\.get\('probe'\) !== 'off'; \}/, 'walking by day only; ?probe=off keeps the sky light');
assert.match(viewer, /var roomPr = null/, 'its own name (the walker already has a probe function)');
assert.match(viewer, /function albedoLum\(m\)/, 'envScale judges dark by colour times the map average');
assert.ok(viewer.includes('albedoLum(m2) < 0.3'), 'dark glosses below 0.3 keep a low reflection');
assert.match(viewer, /b\.grp === 'arch' && look && \/\\btv\\b\|televis\|display\/i[^\n]*archScreenMat/, 'every part of a Revit TV is one black screen (the frame won the depth test, owner 116 round two: the TV is black)');
assert.match(viewer, /function probe\(x, z, dir\)/, 'the walker\'s probe is untouched');
assert.match(viewer, /textureCube\(src, vec3\(-vDir\.x, vDir\.y, vDir\.z\)\)/, 'the cube is mirrored once before PMREM (r128 reads cubes mirrored)');
assert.match(viewer, /if \(far > 1\.2 && \(!PILOT_LOD1 \|\| roomPr\.still > 0\.35 \|\| far > 3\)\) probeStart\(\);/, 'phones take a picture once the visitor stops, or is over 3 m from the last one');
assert.match(viewer, /\(Array\.isArray\(o\.material\) \? o\.material : \[o\.material\]\)\.forEach\(function \(m2\)/, 'environment strength reaches multi-material pieces');
console.log('PASS furniture: ambiguous family names, equipment with cabinet finishes, category survival through publish packing, plan furniture against its walls, bedroom and kitchen boards');
assert.match(source('addBedThrow', 'placePilotModel'), /intersectObjects\(hits/, 'the bed throw follows the duvet surface (cast down onto it), never a floating slab');
assert.match(source('dressStands', 'fitBedsToStands'), /f\.role !== 'NQ-TBL-007'/, 'bedside lamps stand only on nightstands (the library one, or an own piece standing in for it)');
// The office's own SketchUp furniture (trial, 2026-12-17): read from the private data folder, never from git, each piece first and the earlier one where it does not fit
assert.match(source('loadOwnFurniture', 'bedPilotPlan'), /new URL\('\.\.\/data\/furniture\/', pilotDir\)/, 'own furniture comes from data/furniture (ignored by git like the villa data)');
assert.match(source('loadOwnFurniture', 'bedPilotPlan'), /\.catch\(function \(\) \{ return book; \}\)/, 'without that folder the earlier set loads unchanged');
assert.match(viewer, /plan = seatPilotPlans\(job\.seat, book\) \|\| seatPilotPlans\(job\.seat, book, true\)/, 'a seat the own piece does not fit takes the earlier one');
assert.match(viewer, /realTvUnits\(book\[tvCode\], tvCode !== REAL_TV && book\[REAL_TV\]\)/, 'a TV the own unit does not fit takes the earlier one');
assert.match(viewer, /sofas = sofas\.concat\(realSofaRuns\(book\[REAL_SOFA\], book\)\)/, 'a run the own sofa does not fit takes the earlier one');
assert.ok((await readFile(new URL('../.gitignore', import.meta.url), 'utf8')).includes('public/showcase/data/*'), 'the private furniture folder stays out of the public repo');
assert.match(viewer, /var BED_KING = libParam\('bed', \/\^NQ-BED-00\[12\]\$\/, 'NQ-BED-002'\)/, 'a king bed is the low oak frame by default (the owner, 2026-12-17)');
assert.match(source('realSofaRuns', 'cutModel'), /bedroomChairs\(r, lo, hi, d0, d1, bedRoom/, 'a bedroom seating run takes armchairs, never a sofa');
// an arm cut off a sofa leaves a straight closed end (the owner, 2026-12-24: torn, saw-toothed sofa ends)
class Attr { constructor(array, itemSize) { this.array = array; this.itemSize = itemSize; this.count = array.length / itemSize; } getX(i) { return this.array[i * this.itemSize]; } getY(i) { return this.array[i * this.itemSize + 1]; } getZ(i) { return this.array[i * this.itemSize + 2]; } }
const FakeTHREE = {Float32BufferAttribute: Attr, BufferGeometry: class { constructor() { this.attributes = {}; } setAttribute(k, v) { this.attributes[k] = v; } computeBoundingBox() {} }};
const clipAtX = new Function('THREE', source('clipAtX', 'cutModel') + '\nreturn clipAtX;')(FakeTHREE);
const box = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [i & 1 ? 2 : 0, i & 2 ? 1 : 0, i & 4 ? 1 : 0]);
const boxFaces = [0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5];
for (const side of [1, -1]) {
  const cut = clipAtX({attributes: {position: new Attr(box.flat(), 3)}}, boxFaces, 1.3, side, true).attributes.position;
  let vol = 0, area = 0;
  for (let t = 0; t < cut.count; t += 3) {
    const [p, q, r] = [t, t + 1, t + 2].map((i) => [cut.getX(i), cut.getY(i), cut.getZ(i)]);
    assert.ok([p, q, r].every((v) => (1.3 - v[0]) * side > -1e-6), 'nothing is left past the cut');
    const u = q.map((v, i) => v - p[i]), w = r.map((v, i) => v - p[i]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    vol += (p[0] * n[0] + p[1] * n[1] + p[2] * n[2]) / 6;
    if ([p, q, r].every((v) => Math.abs(v[0] - 1.3) < 1e-6)) area += n[0] * side / 2;
  }
  assert.ok(Math.abs(vol - (side > 0 ? 1.3 : 0.7)) < 0.01, `the cut piece is closed and whole (${vol})`);
  assert.ok(Math.abs(area - 1) < 0.01, `the open end is covered, facing out (${area})`);
}
assert.match(source('bedroomChairs', 'realSofaRuns'), /\(len - 0\.4\) \/ \(2 \* cw\) >= 0\.9/, 'two bedroom chairs only with 30 cm between their arms; otherwise one chair and the side table');
