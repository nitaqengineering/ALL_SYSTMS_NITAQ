// The way from Revit to the showcase, for any villa: every mistake one model taught us, on made-up
// data (no client data ever enters the repo), so a new model does not bring it back.
// - storeys, spaces and rooms are read from their names whoever drew them (English, Arabic, codes);
// - texts far from the house, doubled triangles and forgotten geometry do not reach the visitor;
// - one bad element, a localized Revit or an accent in a name never stops the export (2024 and 2026);
// - the engineers' package holds every tool the button needs;
// - the viewer: a room is inside whatever level its floor is on, whole bathrooms tiled, one worktop.
import assert from 'node:assert/strict';
import {readFileSync, mkdtempSync, writeFileSync, rmSync, existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import vm from 'node:vm';
import {storeyKind, isSpaceLabel, pickLevels, roomType, arabicName} from '../tools/revit/showcase_names.mjs';
import {checkVilla} from '../tools/revit/showcase_check.mjs';

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

// 1. names
for (const [name, kind] of [['GR', 'ground'], ['GFL', 'ground'], ['DH-GF +0.00', 'ground'], ['الدور الأرضي', 'ground'], ['1ST', 'first'], ['L01', 'first'], ['DH-FF +4.35', 'first'],
  ['الطابق الأول', 'first'], ['2ND F.F.L.', 'second'], ['RF', 'roof'], ['سطح', 'roof'], ['Basement', 'basement'], ['INT', null]]) assert.equal(storeyKind(name), kind, 'storey of ' + name);
for (const [name, type] of [['Master Bath', 'wet'], ['W.C 2', 'wet'], ['Powder Room', 'wet'], ['TOIL.', 'wet'], ['حمام ضيوف', 'wet'], ['Washing Room', 'service'], ['Bedroom Dress', 'service'], ['Guest Majlis', 'majlis'],
  ['مجلس', 'majlis'], ['BED ROOM-3', 'bedroom'], ['غرفة نوم', 'bedroom'], ['Pantry', 'kitchen'], ['Balcony', 'terrace']]) assert.equal(roomType(name), type, 'type of ' + name);
assert.equal(arabicName('Bath 2'), 'حمام 2'); assert.equal(arabicName('مجلس الرجال'), 'مجلس الرجال');
for (const t of ['BATH', 'المجلس', 'Dirty Kitchen']) assert.ok(isSpaceLabel(t), t + ' names a space');
for (const t of ['5.40', '25 sqm', 'AREA = 210', 'ROAD', 'Neighbour']) assert.ok(!isSpaceLabel(t), t + ' names no space');

const sq = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const level = (name, elevation, o = {}) => ({name, id: name, elevation, height: 4, rooms: [], slabs: [], walls: [], notes: [], furniture: [], ...o});
{ // one storey drawn on two Revit levels, a stray level, names 120 m from the house
  const got = pickLevels([level('INT', 0.3, {slabs: [{poly: sq(0, 0, 20, 15), top: 0}]}),
    level('GR', 0.75, {rooms: [{id: '1', name: 'Bath', poly: sq(0, 0, 3, 2), area: 6}], slabs: [{poly: sq(0, 0, 20, 15), top: 0}], notes: [{x: 5, y: 5, text: 'Majlis'}, {x: 140, y: 5, text: 'Kitchen'}]}),
    level('Level 1', 4.75, {rooms: [{id: '2', name: 'Bedroom', poly: sq(0, 0, 4, 4), area: 16}], slabs: [{poly: sq(0, 0, 20, 15), top: 0}]})]);
  assert.deepEqual(got.map((g) => g.name), ['Ground Floor', 'First Floor'], 'storeys by name, then by height');
  assert.deepEqual(got[0].labels.map((t) => t.text), ['Majlis'], 'a name 120 m away is left out');
}

// 2. the build, on a small house with a doubled wall and a piece forgotten 300 m away
const dir = mkdtempSync(join(tmpdir(), 'showcase-export-'));
try {
  const ex = {project: {name: '107-Villa.rvt', ref: 'T'}, views: [], furniture: [], skipped: [{what: 'room', id: 9}],
    levels: [level('GR', 0, {rooms: [{id: '1', name: 'Bath', type: 'wet', typeSource: 'name', area: 6, poly: sq(0, 0, 3, 2)}], slabs: [{poly: sq(0, 0, 12, 10), top: 0}]})]};
  const tri = (x) => [x, 0, 0, x + 4000, 0, 0, x, 3000, 0];
  const mesh = {looks: {}, doors: [], view: '{3D}', info: {sectionBox: true, links: 0, failed: 1, failedNames: ['Doors: Entrance'], viewFrom: 'WORK', viewHid: ['الفرش'], stillHidden: [], lostImages: ['NQ Oak']}, buckets: {
    'wall|240,240,240|0|': {p: tri(0), i: [0, 1, 2]}, 'ext|200,200,200|0|': {p: tri(0), i: [1, 2, 0]}, 'arch|90,90,90|0|': {p: tri(0), i: [2, 1, 0]}, 'pave|90,90,90|0|': {p: tri(300000), i: [0, 1, 2]}}};
  writeFileSync(join(dir, 'export.json'), JSON.stringify(ex)); writeFileSync(join(dir, 'mesh.json'), JSON.stringify(mesh)); writeFileSync(join(dir, 'cfg.json'), '{}');
  execFileSync(process.execPath, ['tools/revit/showcase_build.mjs', join(dir, 'export.json'), 'test-villa', join(dir, 'cfg.json'), join(dir, 'mesh.json'), dir], {stdio: 'pipe', cwd: new URL('..', import.meta.url)});
  const s = {window: {}}; vm.runInNewContext(readFileSync(join(dir, 'test-villa.js'), 'utf8'), s);
  const D = s.window.NITAQ_SHOWCASE;
  assert.equal(D.mesh.buckets.map((b) => b.grp).sort().join(), 'arch,wall', 'the doubled face and the forgotten piece are gone, the face looking the other way stays');
  assert.equal(D.mesh.step, 1, 'the model keeps its 1 mm');
  assert.equal(D.project.name, '107-Villa', 'the file ending is not part of the villa name');
  assert.deepEqual(JSON.parse(JSON.stringify(D.exportInfo)), {step: 1, sectionBox: true, links: 0, skipped: 2, lostImages: ['NQ Oak'], skippedNames: ['Doors: Entrance'], view: '{3D}', viewFrom: 'WORK', viewHid: ['الفرش'], stillHidden: []});
  const r = checkVilla({data: D, bin: readFileSync(join(dir, 'test-villa.bin'))});
  assert.ok(r.warnings.length >= 3, 'a section box, skipped elements and a lost image are told before the upload');
  assert.ok(r.warnings.some((w) => w.ar.includes('Doors: Entrance')), 'an element left out is told by its name');
  assert.ok(r.notices.some((w) => w.ar.includes('WORK') && w.ar.includes('الفرش')), 'a view that hid the furniture is told');
} finally { rmSync(dir, {recursive: true, force: true}); }

// 3. the exporters
const plan = read('tools/revit/showcase_export.py'), solid = read('tools/revit/showcase_export_mesh.py');
for (const [name, src] of [['showcase_export.py', plan], ['showcase_export_mesh.py', solid]]) {
  assert.match(src.split(/\r?\n/).slice(0, 2).join('\n'), /coding[:=]\s*utf-8/, name + ' declares utf-8 (Arabic names)');
  assert.ok(!/Category\.Name\s*(==|in)\b/.test(src), name + ' never compares a category by its translated name');
}
for (const [what, src, re] of [
  ['one bad element does not stop the plan', plan, /def guarded\(what, el, fn\)/], ['only the main design option', plan, /def in_design\(/], ['rooms of the last phase', plan, /def of_last_phase|of_last_phase =/],
  ['a missing 3D element is counted, not fatal', solid, /failed\.append\(/], ['ElementId in 2024 and 2026', solid, /def eid\(/], ['ElementId in 2024 and 2026 (plan)', plan, /def eid\(/],
  ['a stair is exported once', solid, /def part_of_stair\(/], ['linked models', solid, /def add_link\(/], ['categories by id', solid, /def cat_ids\(/], ['names in any language', solid, /def js\(/],
  ['a door in a curtain wall (no location point) is exported', solid, /p = d\.Location\.Point if spot else c/], ['a door that cannot swing still stands', solid, /hs, route = \[\], None/],
  ['a working view that hides the furniture is not what the visitor gets', solid, /def hidden_in\(/]]) assert.match(src, re, what);
let python = null; for (const p of ['python', 'python3']) { try { execFileSync(p, ['--version'], {stdio: 'pipe'}); python = p; break; } catch { /* not here */ } }
if (python) for (const src of ['showcase_export.py', 'showcase_export_mesh.py']) execFileSync(python, ['-c', 'import ast,io,sys; ast.parse(io.open(sys.argv[1], encoding="utf-8").read())', 'tools/revit/' + src], {stdio: 'pipe', cwd: new URL('..', import.meta.url)});

// 4. the package: every tool a packed tool imports is packed with it
const pack = read('tools/revit/pack-showcase-extension.mjs'), packed = [...pack.match(/for \(const f of \[([^\]]+)\]\)/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
for (const f of packed) {
  assert.ok(existsSync(new URL('../tools/revit/' + f, import.meta.url)), f + ' exists');
  if (f.endsWith('.mjs')) for (const m of read('tools/revit/' + f).matchAll(/from '\.\/([^']+)'/g)) assert.ok(packed.includes(m[1]), `${f} needs ${m[1]} in the package`);
}

// 5. the viewer keeps the owner's notes on every villa
const js = read('public/showcase/showcase.js');
for (const [what, re] of [
  ['a room is inside even when its floor is on another level', /var inside = r\.type !== 'terrace', col = r\.type === 'wet' \? '#ff00ff'/],
  ['a named bathroom without a room is tiled whole', /im\.data\[i4\] = 255; im\.data\[i4 \+ 2\] = 255;/],
  ['the self-check finds bathroom walls left in paint', /out\.wetWalls\.bad\.push\(/],
  ['one worktop, one upstand', /oldUpstands\.push\(ub\)/],
  ["no remains of Revit's cabinet beside the new vanity", /oldUpstands\.push\(ob2\)/],
  ['a frame taken away stays away', /if \(live && !live\[t\]\) continue;/],
  ['a model without rooms does not say 0 bedrooms', /if \(all\.length\) facts\.push/]
]) assert.match(js, re, what);
assert.ok(!/sconces|gardenLamps/.test(js), 'no wall lights are invented on the facade or indoors');
console.log('PASS showcase export: storeys, spaces and rooms by name; far texts, doubled faces and forgotten pieces out; one bad element never stops it; the package is complete; the notes hold on every villa');
