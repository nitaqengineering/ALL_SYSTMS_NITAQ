import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {readVilla} from '../tools/revit/showcase_publish.mjs';

const viewer = await readFile(new URL('../public/showcase/showcase.js', import.meta.url), 'utf8');
const source = (name, next) => {
  const start = viewer.indexOf('  function ' + name + '(');
  const end = viewer.indexOf('  function ' + next + '(', start + 1);
  assert.ok(start >= 0 && end > start, name);
  return viewer.slice(start, end);
};

const classification = new Function(
  source('keepsRevitChair', 'revitChairFinish') + source('redressKind', 'buildRealFurniture') +
  '\nreturn {keepsRevitChair, keepsRevitDesk, redressKind};'
)();
for (const name of ['Table Lamp', 'Chair Rail', 'TV Bracket', 'Olive Vase', 'Bamboo Screen', 'Bunk Bed', 'Sofa Bed']) {
  assert.equal(classification.redressKind({name}), '', name);
}
assert.equal(classification.redressKind({name: 'Bedside Table'}), 'table');
assert.equal(classification.redressKind({name: 'Dining_Table (8 Chairs)'}), 'dining');
assert.ok(classification.keepsRevitDesk({name: 'Study Table with 2 Chairs'}));
assert.ok(classification.keepsRevitChair({name: 'كرسي مكتب', kind: 'chair'}));
assert.equal(classification.redressKind({name: 'Lounge Sofa'}), 'seat');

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
const woodMaterial = new Function('rmat', woodSettings + source('woodMaterial', 'M') +
  '\nreturn woodMaterial;')((kind, lightness, color, roughness, texture, scale) => ({kind, color, roughness, texture, scale}));
const oakBoards = woodMaterial(false), oakFrames = woodMaterial(true);
assert.deepEqual(oakBoards, {kind: 'honeyOak', color: '#A67246', roughness: 0.55, texture: 'wood', scale: 0.5});
assert.deepEqual(oakFrames, {...oakBoards, texture: 'woodV'});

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
console.log('PASS furniture: ambiguous family names, equipment with cabinet finishes, and category survival through publish packing');
