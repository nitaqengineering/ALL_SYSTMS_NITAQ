// Showcase presentation tools and the Revit pipeline around them, on a synthetic villa (no client
// data ever enters the repo):
// - every element the viewer looks up by id exists in index.html (a missing one breaks the page);
// - the presentation block (tour, shared view, measuring, notes, versions) is wired in;
// - showcase_build.mjs keeps a room type set in Revit, applies the office's roomTypes and passes
//   its tour through;
// - showcase_check.mjs stops an empty or oversized villa and warns on a villa without names.
import assert from 'node:assert/strict';
import {existsSync, readFileSync, mkdtempSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import vm from 'node:vm';
import {checkVilla, LIMITS} from '../tools/revit/showcase_check.mjs';

const js = readFileSync('public/showcase/showcase.js', 'utf8'), html = readFileSync('public/showcase/index.html', 'utf8');
assert.match(js, /if \(perfEnabled\) renderer\.info\.autoReset = false/, 'count all render passes in debug mode');
assert.match(js, /renderer\.getContext\(\)\.finish\(\)/, 'timed frames wait for the GPU');
assert.match(js, /perfSamples\.length === 120/, 'use 120 samples per camera view');
assert.match(html, /dataMark\('data-fetch-start'\)/, 'mark local and remote data startup');

// 1. ids: $('x') in the viewer must exist in the page (ids the viewer creates itself are listed).
const made = new Set(['pTool']); // the tool in use, on the presentation bar (renderPresent)
const ids = [...new Set([...js.matchAll(/\$\('([A-Za-z][\w-]*)'\)/g)].map((m) => m[1]))];
const missing = ids.filter((id) => !made.has(id) && !new RegExp(`id="${id}"`).test(html));
assert.deepEqual(missing, [], 'viewer ids missing from index.html: ' + missing.join(', '));

// 1b. the floor map is a drawn plan, not a lit top view; it closes on a press outside it.
assert.match(js, /function planPass\(/, 'the plan is drawn from height and use');
assert.match(js, /function planDoors\(/, 'doors keep their leaf and swing on the plan');
assert.match(js, /if \(!planSheet \|\| planSheetKey !== key\)/, 'names are laid out once per sheet, not on every frame');
assert.match(js, /if \(mapBig && S\.walk && e\.target !== map\)/, 'a press outside closes the big map');

// 2. the presentation tools are wired: the dock buttons, the tour, the view link, notes, versions.
for (const id of ['bTour', 'bMeasure', 'bNote', 'tour', 'tourNext', 'tourPrev', 'notes', 'noteDialog', 'noteSend', 'verSel', 'marks'])
  assert.ok(html.includes(`id="${id}"`), 'index.html has #' + id);
for (const fn of ['function viewState()', 'function applyView(str)', 'function tourStops()', 'function measureTap(p)', 'function noteTap(p)', 'function renderVersions()', 'function presentUI()'])
  assert.ok(js.includes(fn), 'viewer has ' + fn);
assert.ok(/renderWalkCtl\(\); presentUI\(\);/.test(js), 'renderUI ends with presentUI');
assert.equal((js.match(/function tourOpen\(/g) || []).length, 1, 'one tourOpen: a duplicate broke the guided tour');
// glass from outside (2026-12-23): reflects the outdoors by day, and the sheer curtains stay behind it
assert.ok(js.includes('mix(glassC, outC, glassOut)') && js.includes('function outsideGlass()') && /m\.renderOrder = \(camera\.position\.x - q\.x\)[^\n]*\? -1 : 3/.test(js), 'outside: mirror glass, curtains behind it');
assert.ok(/KERB = 0\.8/.test(js) && js.includes('h - W.floor <= KERB && overKerb(x, z, h, dir)'), 'a low planter wall outdoors is stepped over');
// one menu (2026-12-23): every button the presentation hides is still reachable from it
{
  const menu = js.slice(js.indexOf('function menuGroups()'), js.indexOf('function toggleInfo()'));
  for (const id of ['bFurn', 'bGarden', 'bPalms', 'bWalls', 'bMeasure', 'bNote', 'bPlan', 'bReset', 'btnPhoto', 'btnVideo', 'btnCameraRoute', 'btnLang', 'fSet', 'fFull'])
    assert.ok(menu.includes(`'${id}'`), 'the menu has ' + id);
  // the places list (2026-12-26): one button instead of a row of names; same names told apart; the tour on the bar
  assert.ok(html.includes('id="pPlace"') && html.includes('id="pplaces"') && !html.includes('pstrip') && !js.includes('pstrip'), 'the row of names is a list behind one button');
  assert.ok(js.includes('if (all[n] > 1) o.name = n') && js.includes("$('pTour').onclick") && js.includes("presentFly(s, s.li, true)"), 'names told apart; the guided tour glides');
  // motion (2026-12-26): one picture melts into the next, the visitor can take the camera mid-move, no live blur over the 3D
  assert.ok(js.includes('function dissolve(fn, ms)') && js.includes('if (veil && !--veil) veilOff();') && js.includes('function flyTake()'), 'dissolves let go once the new frame is drawn; a settling move gives way to the hand');
  assert.ok(!html.includes('backdrop-filter') && !html.includes('font-weight:600'), 'no blur over a moving picture, no fake bold');
  const view = readFileSync(new URL('../public/showcase/view.html', import.meta.url), 'utf8');
  for (const id of ['pPlace', 'pPrev', 'pcap', 'splash', 'tourBar']) assert.ok(view.includes(`id="${id}"`), 'view.html is current: #' + id);
  const src = (a, b) => js.slice(js.indexOf(a), js.indexOf(b, js.indexOf(a)));
  const spaces = new Function('S', 'D', 'door', `var MESH = 1, CX = 0, CY = 0; var mainEntrance = () => door, T = (k) => k; var nm = o => S.lang === 'ar' ? (o.nameAr || o.name) : o.name; var inPoly = () => true;
    ${src('function kindOf(', 'function tourStops()')} ${src('var TOUR_ORDER', 'var TOUR_TXT')}
    ${src('var P_SKIP', 'var P_ICON')} ${src('var P_SERVICE', '/* One picture melts')} return presentSpaces(0).map(o => o.name);`);
  const got = spaces({ lang: 'ar' }, { levels: [{ rooms: [['Bedroom 2', 'غرفة نوم 2'], ['Maid', 'غرفة الخادمة'], ['Bedroom 1', 'غرفة نوم 1'], ['Bath', 'حمام']].map(([name, nameAr]) => ({ name, nameAr, area: 9, _c: [0, 0] })),
    notes: [['Living Area'], ['Living Area'], ['Majles'], ['Area = 97 M / 1044 Sqf'], ['Existing S.b'], ['Outdoor Sitting Area']].map(([name]) => ({ name, x: 0, y: 0 })) }] });
  assert.deepEqual(got, ['المجلس', 'المعيشة 1', 'المعيشة 2', 'جلسة خارجية', 'غرفة نوم 1', 'غرفة نوم 2', 'غرفة الخادمة'], 'the list: Arabic names, in order, no areas or old-plan labels, service rooms last');
  const lv = { levels: [{ rooms: [], notes: [{ name: 'Majles', x: 0, y: 9 }, { name: 'Entrance', x: 1, y: 1 }] }, { rooms: [], notes: [{ name: 'Majles', x: 0, y: 9 }] }] };
  assert.deepEqual(spaces({ lang: 'ar' }, lv, { li: 0, inX: 0, inZ: 0 }), ['mainIn', 'المجلس'], 'the main entrance heads its floor, before the majlis, and is listed once');
  assert.deepEqual(spaces({ lang: 'ar' }, lv, { li: 1, inX: 0, inZ: 0 })[0] !== 'mainIn', true, 'and only its own floor');
}
assert.ok(js.includes("searchParams.set('at'"), 'the share link carries the view');
assert.ok(!/location\.href\.replace\(\/\[\?&\]debug/.test(js), 'the old view-less share handler is gone');
// the interior fixes the user asked for on 2026-12-05 stay in: no seat under a wall TV, wardrobes
// carried up to 2.80 m under a dressing room's dropped ceiling, the flat ceiling with a shadow gap
// and linear tracks instead of the dropped band
assert.ok(js.includes('function tvAboveCell(') && /underTV\(sd, rc\[0\], rc\[1\]\)/.test(js), 'majlis seats skip the TV wall');
assert.ok(/DRESS_H = 2\.8/.test(js) && js.includes('function raiseWardrobes()') && /raiseWardrobes\(\);/.test(js), 'wardrobes raised to 2.80');
assert.ok(/var finishedY = dress \? fy \+ DRESS_H/.test(js), 'dressing rooms get a dropped ceiling at 2.80');
assert.ok(!/var WD = 0\.6, HD = 0\.22/.test(js) && !js.includes("cy -= 0.22"), 'the dropped band and its pelmet are gone');
assert.ok(/new THREE\.SpotLight\(0xFFD2A0/.test(js) && js.includes('2.2 * 2.2'), 'night lights shine down and keep apart');
// realism pass (2026-12-05): relief and sheen on soft goods and wood, linen slub, contact shadows on the floor, AO that works, chairs clear at the corners
assert.ok(js.includes('var RELIEF = {') && js.includes("uniform float triBump; uniform float triSheen;") && js.includes('mat.userData.triBump = rl[0]'), 'fabric, boucle, leather, oak and travertine have relief and fabrics a grazing sheen');
assert.ok(js.includes('var rowRun = runs(6), colRun = runs(2);'), 'linen slub streaks read from a couple of metres');
assert.ok(js.includes('contactMoved.push(') && /h\.point\.y > fp\.y - 0\.15/.test(js), 'each contact shadow lies on the floor really under it (dining chairs had theirs 48 cm under the floor)');
assert.ok(js.includes('u.kernelRadius.value = sa.kernelRadius; u.minDistance.value = sa.minDistance; u.maxDistance.value = sa.maxDistance;'), 'the AO option passes its radius and steps to the shader');
assert.ok(js.includes('function clearCorners(') && (js.match(/clearCorners\(/g) || []).length >= 3, 'dining chairs at the ends step back until clear of the side chairs');
assert.ok(/fillLight\.intensity = keyLight\.intensity \* \(0\.45 \+ 0\.4 \* o\)/.test(js), 'indoors the window light leads and the bounce is softer (0.45 since the 2026-12-08 realism pass)');
// opening screen (2026-12-08): the drone view and "Enter the villa" flight, skipped for a shared view
assert.ok(js.includes('function enterVilla()') && js.includes('function droneFrame(dt)') && js.includes("introDone = !!(Q0.get('at') || Q0.get('intro') === 'off')") && html.includes('id="intro"'), 'the link opens on the house with Enter the villa; ?at= and ?intro=off skip it');
// GPT review (2026-12-08): the window light is really in the scene (a comment had swallowed its scene.add),
// and leaving the opening screen any way (Esc, the model button, a jump) clears it and the fly-in
{
  const code = js.split('\n').map((l) => l.replace(/\/\/.*$/, '')).join('\n');
  assert.ok(/var keyLight = new THREE\.DirectionalLight\([^)]*\);[^\n]*scene\.add\(keyLight\)/.test(code), 'the window light is added to the scene (not inside a comment)');
  const cut = (a, b) => js.slice(js.indexOf(a), js.indexOf(b, js.indexOf(a)));
  const el = (id) => box.els[id] || (box.els[id] = { id, hidden: false, disabled: false, cls: new Set(), classList: { add(c) { el(id).cls.add(c); }, remove(c) { el(id).cls.delete(c); } }, contains: (x) => x === box.els.iGo, blur() { box.document.activeElement = null; } });
  const box = { els: {}, introOn: true, fly: { t: 1 }, setTimeout() {}, document: { activeElement: null } };
  box.$ = el; box.document.activeElement = el('iGo'); el('intro');
  vm.runInNewContext(cut('  function hideIntro()', '  function enterVilla()') + cut('  function endArrival()', '\n') + '\nendArrival();', box);
  assert.ok(box.introOn === false && box.fly === null && box.els.iGo.disabled && box.els.iAlt.disabled && box.document.activeElement === null && !box.els.app.cls.has('introing'), 'ending the arrival hides the screen, stops the flight, disables its buttons and frees the focus');
  assert.ok(/function placeWalker\(x, z\) \{\r?\n    endArrival\(\);/.test(js) && /\} else \{\r?\n      endArrival\(\);/.test(js), 'every jump of the walker and leaving walk mode (Esc too) end the opening screen and the fly-in');
  assert.ok(js.includes('if (!calm) drone.th') && js.includes('if (!calm) fly = {'), 'reduced motion: no orbit, no flight');
}
// softer shadows (user, 2026-12-08: "the shadows are too dark"): AO capped at 40 %, radius 0.5, lighter contact core
assert.ok(js.includes('min(cap, oc * strength)') && js.includes("cap: { value: +(debugParams.get('aoCap') || 0.28) }") && js.includes("sa.maxDistance = +(debugParams.get('aoMax') || 0.005);") && js.includes("G.userData.kind !== 'table'") && js.includes('map: contactTexture(), transparent: true, opacity: 0.26'), 'contact shading stays local and does not paint the whole tabletop footprint on the floor');
assert.ok(js.includes('x = max(x - lift, 0.0) / (1.0 - lift); x = mix(mix(x, x * x * (3.0 - 2.0 * x), con), roomCurve(x), room);') && js.includes("lift: { value: +(debugParams.get('gL') || 0.02) }"), 'the walk grade sets a black level and a filmic contrast (effects pass 2026-12-12)');
assert.ok(js.includes('targets = [vz + Math.PI + SUN_OFF, vz + Math.PI - SUN_OFF]') && js.includes("get('sunOff') || 40") && js.includes('MIN = 22 * Math.PI / 180'), 'the sun stands about 40 degrees off the back of the arrival view and never square on a facade, so outdoor shadows fall where the visitor looks (owner, 2026-12-12)');
// the owner, 2026-12-24: "burnt or pale": rooms get their own curve, white ends short of 1, and the baked room light stops at the door
assert.ok(js.includes("get('ex') || 0.8)") && js.includes('gp.uniforms.room = ROOM_U;') && js.includes('GI_K * (1 - outAmt)'), 'no burnt or pale day picture: room curve shared with the pass, baked light indoors only');
{ // the curve as the shader has it: rising, deeper below the walls' light, never pure white
  const [, piv] = js.match(/get\('gP'\) \|\| ([\d.]+)/).map(Number), [, deep] = js.match(/get\('gD'\) \|\| ([\d.]+)/).map(Number);
  assert.ok(js.includes('return b * (1.0 - deep * (1.0 - b / piv)) + (1.0 - piv) * t * (1.0 + deep - (deep + 0.06) * t); }'));
  const f = (x) => { const t = Math.max(x - piv, 0) / (1 - piv), b = Math.min(x, piv); return b * (1 - deep * (1 - b / piv)) + (1 - piv) * t * (1 + deep - (deep + 0.06) * t); };
  for (let x = 0; x < 1; x += 0.01) assert.ok(f(x + 0.01) >= f(x) - 1e-9, `the room curve rises at ${x}`);
  assert.ok(f(0.25) < 0.22 && f(0.25) > 0.2 && f(1) < 0.98 && f(1) > 0.93, 'some depth in the shade, yet doors and plants not darker than the room (owner, 2026-12-26), soft whites');
}
assert.ok(js.includes('sun.intensity = SUN_IN + (2.5 - SUN_IN) * o;') && js.includes("get('sunIn') || 1.9"), 'indoors the sun through the windows reads as real sun patches (owner, 2026-12-12)');
// shortcomings after the realism pass (2026-12-05): brass shoes on the dining chair, metals stay bright, AO on by default on a desktop
assert.ok(/legs4\(.*sabot='metal', sabot_h=\.065\)/.test(readFileSync('tools/revit/build-furniture-library.py', 'utf8')), 'the dining chair stands on 6.5 cm brass shoes, as on board 02');
assert.ok(js.includes('m2.metalness > 0.5 ? Math.max(k, 0.85) : dark ? 0.15 : k'), 'brass and chrome keep their reflections indoors (dark glosses: little of the room light, 2026-12-12)');
assert.ok(js.includes("ao: !(window.matchMedia && matchMedia('(pointer: coarse)').matches)"), 'AO on by default on a desktop, off on phones');
assert.ok(js.includes('if (narrow < 1.0) { kitchenSkipped.push('), 'a "pantry" label by a dining counter (an 80 cm strip) is not a kitchen and leaves the wall untiled');
assert.ok(js.includes("KeyQ: 'q', KeyE: 'e'") && js.includes('var rise = (W.keys.q ? 1 : 0) - (W.keys.e ? 1 : 0);'), 'Q and E raise and lower the eye while walking, as in Lumion');
assert.ok(js.includes("smp[i0][1] < y0 + 1.5) {") && js.includes("cy = smp[i0][1]; off = smp[i0][0] + 0.05;") && js.includes('addScaledVector(nrm, off)'), 'a curtain at a window set in a thick wall hangs from the room ceiling, past the reveal');
assert.ok(js.includes("pocket = true; cy = y0;") && js.includes('(pocket ? 0.08 : 0)'), 'a curtain pocket in the ceiling holds the curtain from the room ceiling height, never the slab above it (diba)');
assert.ok(js.includes('if (D.curtains !== false) timed(\'buildCurtains\''), 'an export without curtains (Revit button) adds none');
assert.ok(js.includes('canon[idx[i]]') && js.includes('var joint = edgeQueue.filter(') && js.includes('creaseEdges(jg, 30, true)') && js.includes('mvPosition.xyz *= 1.0 - min(0.003, 0.04 / max(length(mvPosition.xyz), 0.001))'), 'curves smooth across Revit strips; facade edges drawn across elements, dark and in front of their faces');
assert.ok(js.includes("wall: '#F3F1EC'") && js.includes('if (wall) mat.userData.triBump = 0.0002;'), 'walls: light warm limewash with a faint plaster relief');
assert.ok(js.includes('W.lift = 0; W.crouch = false; // a saved view') && js.includes('.concat(W.lift ? [r3(W.lift)] : [])') && js.includes('W.lift = Math.max(0.4 - EYE, Math.min(40, n[6] || 0))') && js.includes('else if (left.length === 1 && gone.length)'), 'GPT review: views reset or keep the Q/E height; back-to-back faces cancel in pairs');
assert.ok(js.includes("function outdoorKind(b, look)") && js.includes("var glass = b.opacity < 1 && !water;") && js.includes('grass: lawn, interlock: interlock, ripple: ripple') && js.includes('flat shading stays: the paving has no normals'), 'outdoor: water is water (not window glass, never black), lawns and interlock textured');
assert.ok(js.includes('Math.max(tb.topH + 1.2, Math.min(2.4, H - 0.7))') && js.includes('!onWall(pl, t, y - 0.03)) return null;') && js.includes('glow: onWall(pl, t, y - 0.72) ? 0.75') && html.includes('<div hidden><!-- the list of spaces is not shown'), 'dining pendant over the eye; cove wash only on a wall at the room edge; spaces list hidden');
assert.ok(js.includes('mirrorGroup.add(mir); mirrorStandIn(mir);') && js.includes('var reach = pl.named ? 0.15 : 0.1;'), 'every mirror has a polished stand-in (only the nearest renders live); plain glass on a wet-room wall is a mirror');
assert.ok(js.includes('dryFloorRoughnessOffset = (1.0 - marbleColor.g) * 0.08;') && js.includes('ROUGH.zoneFloor.toFixed(2)'), 'floor shader distinguishes honed marble and matte porcelain using the existing colour sample');
assert.ok(js.includes('coverGeometry.computeVertexNormals()') && js.includes('body.add(cover)'), 'fallback bed cover is a draped surface with smooth normals');
assert.ok(js.includes('new THREE.RingGeometry(0.026, 0.046, 20)') &&
  js.includes('spotLens.emissiveIntensity = S.night ? 0.85 : 0.08;') &&
  js.includes('washMat.opacity = S.night ? 0.32 : 0.10;') &&
  js.includes('s.chand ? 1.25 : s.wash ? 0.45'), 'dusk uses recessed lenses and limits overlapping wall and fixture light');
// villa 116, second round (2026-12-05): walking, stair, pendant, curtains, skirting, pantry, basins, TV, wall stripes
assert.ok(/BIG_STEP = 0\.55/.test(js) && js.includes('function wideAt(') && /stepAt\(nx, nz, dir\)/.test(js), 'a 45-55 cm step onto a wide landing is walkable (back corridor, under the stair, roof)');
assert.ok(js.includes('function stairByShape(') && /if \(!hasStair\) stairByShape\(meshes\)/.test(js), 'a stair modelled as plain floors is found by its shape and dressed');
assert.ok(/k === 'dining' \? \(H > 4\.2 \? 2\.4/.test(js), 'the dining pendant hangs at 2.40 m under a high ceiling');
assert.ok(js.includes("inner = { type: 'enclosed court' }") && js.includes("why.push('outdoor label')"), 'no curtains on glass into an enclosed court; an outdoor seating area keeps them');
assert.ok(/var yc = f \+ 0\.02, pts = \[\]/.test(js), 'skirting from the face cut at the floor height, for walls that run down to the slab');
assert.ok(/pantry\|مطبخ\|بانتري\|تحضير/.test(js) && js.includes('kitchenFromEmpty.push(') && /type === 'kitchen' \? 2 : 9/.test(js), 'a pantry gets kitchen cabinets, even with no casework in Revit');
assert.ok(/W < 1\.3 && Dp < 0\.65/.test(js), 'a Revit vanity unit up to 1.30 m is rebuilt like a basin');
assert.ok(/return 'screen'/.test(js) && /case 'screen'/.test(js), 'a TV screen is black glass');
assert.equal((js.match(/function washTexture\(/g) || []).length, 1, 'one washTexture: a second one turned the wall washers into hard stripes');
assert.ok(js.includes('function coveWashTexture('), 'the cove wash has its own texture');
// villa 116 (2026-12-05): no double-click pointer lock; curved walls smooth; no rug in an
// irregular room; facades with a grazing sun, a sky fill and a render texture; finer curves on export
assert.ok(!/dblclick|requestPointerLock|دبل كليك|double-click/.test(js), 'no double-click mouse look');
assert.ok(js.includes('function smoothIndexed') && /SMOOTH_WALLS\[b\.grp\]\) g = smoothIndexed/.test(js), 'curved walls shade round');
assert.ok(js.includes('function irregularForRug') && /taken \|\| odd\) return/.test(js), 'no big rug in an irregular room');
assert.ok(js.includes('skyFill') && js.includes('35 * Math.PI / 180') && js.includes('extPlMean'), 'facades: grazing sun, sky fill, render texture');
assert.ok(/Triangulate\(0\.35 if isinstance\(f, DB\.PlanarFace\) and not curved_edge\(f\) else 0\.8\)/.test(readFileSync('tools/revit/showcase_export_mesh.py', 'utf8')), 'curved faces and flat faces with a curved edge exported finer');
assert.ok(js.includes('function refineArcs') && js.includes('preGeo.get(b) || rawGeo(b)') && js.includes('COS_ARC'), 'arches split onto their true circles before shading');
assert.ok(js.includes('ceilingTracks = tracks.length') && js.includes('function washTexture()'), 'linear tracks and the wall wash are built');
// both languages carry every new string
const block = (lang) => js.slice(js.indexOf(`    ${lang}: { k:`), js.indexOf(lang === 'ar' ? '    en: { k:' : '  var FLOOR'));
for (const k of ['tour', 'measure', 'note', 'notes', 'noteSend', 'versions', 'copied', 'glLost', 'reload'])
  for (const lang of ['ar', 'en']) assert.ok(new RegExp(`\\b${k}: '`).test(block(lang)), `${lang}.${k}`);

// 3. the build: explicit types, the office's room types, the tour.
const dir = mkdtempSync(join(tmpdir(), 'nitaq-present-'));
try {
  const square = (x, y, s) => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
  const room = (id, name, type, x, typeSource = 'name') => ({id, name, type, typeSource, area: 20, poly: square(x, 0, 4.5), _c: [x + 2.25, 2.25]});
  const ex = {project: {name: 'Test Villa'}, views: [{name: 'View 1', eye: [2, 2, 1.6], dir: [1, 0, 0]}], furniture: [],
    levels: [{name: 'GF', elevation: 0, height: 3.2, slabs: [{poly: square(0, 0, 20)}], walls: [], notes: [{x: 15, y: 15, text: 'Majlis'}],
      rooms: [room('1', 'Office', 'living', 0), room('2', 'Study Room', 'hall', 5, 'revit'), room('3', 'Wash', 'wet', 10), room('4', 'Trophy Rm.', 'hall', 15)]}]};
  writeFileSync(join(dir, 'export.json'), JSON.stringify(ex));
  writeFileSync(join(dir, 'cfg.json'), JSON.stringify({roomTypes: {'Trophy Rm.': 'majlis', 'Study Room': 'living', 'Office': 'not-a-type'},
    tour: [{room: 'Majlis', ar: 'المجلس أولًا'}, {view: 0, en: 'From the door'}, {bogus: true}]}));
  execFileSync(process.execPath, ['tools/revit/showcase_build.mjs', join(dir, 'export.json'), 'test-villa', join(dir, 'cfg.json'), '', dir], {stdio: 'pipe'});
  const box = {window: {}};
  vm.runInNewContext(readFileSync(join(dir, 'test-villa.js'), 'utf8'), box);
  const D = box.window.NITAQ_SHOWCASE, types = Object.fromEntries(D.levels[0].rooms.map((r) => [r.name, r.type]));
  assert.equal(types['Trophy Rm.'], 'majlis', 'office roomTypes apply');
  assert.equal(types['Study Room'], 'hall', 'a type set in Revit wins over the office list');
  assert.equal(types['Office'], 'living', 'an unknown type in the list is ignored');
  assert.equal(types['Wash'], 'service', 'a wash basin is not a bathroom');
  assert.deepEqual(JSON.parse(JSON.stringify(D.tour)), [{room: 'Majlis', ar: 'المجلس أولًا'}, {view: 0, en: 'From the door'}]);

  // 4. the pre-publish check on that villa (no model yet) and on made-up extremes.
  let r = checkVilla({data: D, bin: null});
  assert.equal(r.ok, false); assert.ok(r.errors.some((e) => /mesh|3D model/.test(e.en)));
  const mesh = {buckets: [{count: 3000}]};
  r = checkVilla({data: {...D, mesh}, bin: Buffer.alloc(1024)});
  assert.equal(r.ok, true, JSON.stringify(r.errors)); assert.equal(r.stats.triangles, 1000);
  r = checkVilla({data: {...D, mesh}, bin: Buffer.alloc((LIMITS.binMB + 1) * 1048576)});
  assert.equal(r.ok, false, 'over the storage limit');
  r = checkVilla({data: {...D, mesh: {buckets: [{count: LIMITS.triangles * 3 + 3}]}}, bin: Buffer.alloc(10)});
  assert.equal(r.ok, false, 'too heavy for ordinary devices');
  r = checkVilla({data: {...D, mesh, levels: [{...D.levels[0], rooms: [], notes: [{x: 1, y: 1, name: 'Store'}]}]}, bin: Buffer.alloc(10)});
  assert.ok(r.ok && r.warnings.some((w) => /main space/.test(w.en)), 'no main space named: a warning');
  r = checkVilla({data: {levels: []}, bin: null});
  assert.equal(r.ok, false);
} finally {
  rmSync(dir, {recursive: true, force: true});
}

// the owner's walk of 4067 (2026-12-26): no freeze at the first mirror, skirting in the floor's stone, square doors, a real lift door, pictures on plain walls
// the walk always starts at the building's main entrance, read from the building itself (owner, 2026-12-26)
assert.ok(js.includes('function findEntrance()') && js.includes('function leads(d)') && js.includes('if (!leads(d)) return;'), 'the main entrance is a door between the open ground and the house');
assert.ok(js.includes('exteriorGates.some(function (g) { var ax') && js.includes('2 * seenBy') && js.includes('(steps ? 1 : 0)'), 'width, name, porch, steps, gate and the Revit exterior views choose the main one');
assert.ok(js.includes('a door set in a glass opening (116)') && js.includes('on the step before the door (4006)'), 'a door inside a glass front, and an entrance known only by its name, are found too');
assert.ok(js.includes('if (sp.door && goIn(') && js.includes('if (goIn(false, true)) return;'), 'the walk, the tour and the way in from outside all go through it');

// tap a sofa or a chair, change its cloth (owner, 2026-12-26)
assert.ok(js.includes('seatPieces = listSeats();') && js.includes('seatsStart(); })') && js.includes("chosenCode('sm', own)") && js.includes('localStorage.setItem(SKEY, seatsCode())'), 'the seating takes a new cloth, kept on this device and in the shared link');
assert.ok(js.includes('!m2.userData.cloth && albedoLum(m2) < 0.3') && js.includes('m.polygonOffsetFactor = 0;'), 'a dark cloth is not lit as a black screen, and never shows through the throw on it');
// tap the kitchen, change its fronts or its worktop (owner, 2026-12-26)
assert.ok(js.includes('kitchens = listKitchens();') && js.includes('kitchensStart(); seatsStart(); })') && js.includes("chosenCode('km', own)") && js.includes('localStorage.setItem(KKEY, kitchensCode())'), 'the kitchen takes new fronts and worktops, kept on this device and in the shared link');
// tap a curtain or a rug, change its cloth (owner, 2026-12-26)
assert.ok(js.includes('rugPieces = listRugs();') && js.includes('textilesStart(); kitchensStart();') && js.includes("chosenCode('tm', own)") && js.includes('localStorage.setItem(TKEY, textilesCode())') && js.includes('m === curtainMat || m.userData.voile'), 'curtains and rugs take a new cloth, kept on this device and in the shared link; a sheer one casts no contact shade');
// tap a wall, change its material (owner, 2026-12-26)
assert.ok(js.includes('function wallTap(') && js.includes('if (outOfDoors(w.point, n)) return null;'), 'a tapped wall takes a new material indoors; the facade keeps its Revit colour');
assert.ok(js.includes("chosenCode('wm', own)") && js.includes("['wm', 'fm', 'sm', 'km', 'tm', 'gm', 'xm'].some(") && js.includes('localStorage.setItem(WKEY, wallsCode())'), 'the chosen wall materials come back on this device and travel with the shared link');
assert.ok(js.includes('look(eye);') && js.includes('never out of the place\'s own outline'), 'all the walls of an L-shaped place are found');
// a tap on a door goes through it (owner, 2026-12-26: "I can't get into the villa")
assert.ok(js.includes('if (tapEntrance(f)) {') && js.includes('way = wayThrough(f)') && js.includes('W.target = W.target.next'), 'a tapped door is walked through, and the main door leads in');
assert.ok(js.includes('if (fly) return; // on the way in already') && js.includes('if (!fly || !fly.entry) flyTake();') && js.includes('goIn(false, false, true)'), 'tapping again on the way in never starts it over, and it starts from where the visitor stands');
// floors too, and the 14 ambientCG materials in groups (owner, 2026-12-26)
assert.ok(js.includes('function floorFace(x, z, y)') && js.includes('G.room[j] === rm') && js.includes('the terraces keep their paving'), 'a tapped floor changes in its own place only: the walls bound it, a bath or a kitchen stays on its own');
assert.ok(js.includes("chosenCode('gm', ownG)") && js.includes('localStorage.setItem(GKEY, groundsCode())') && js.includes("u.searchParams.set('gm', groundsCode())"), 'the interlock and the terraces take a new paving, kept on this device and in the shared link');
assert.ok(js.includes("['bed', 'tv'].forEach(function (kind)"), 'in a bedroom the feature wall is the one behind the bed, not behind its television');
assert.ok(js.includes('ceilGroup.add(washMesh); washOnWalls();') && js.includes('wallsFrom(code); washOnWalls();'), 'the arcs of light take the wall\'s own colour: no grey patches on navy, also after a reload');
{
  const list = (name, end) => js.slice(js.indexOf(name), js.indexOf(end, js.indexOf(name)));
  const walls = list('var WALL_MATS = [', 'function matPhoto'), looks = list('var LOOKS = [', '];'), rows = [...looks.matchAll(/id: 'look\d'.*?wall: '(\w+)', focus: '(\w+)', floor: '(\w+)', bedFloor: '(\w+)', seat: '(\w+)', acc: \['(\w+)', '(\w+)', '(\w+)'\], dining: '(\w+)', curtain: '(\w+)', rug: '(\w+)', kit: \['(\w+)', '(\w+)'\]/g)];
  assert.equal(rows.length, 5, 'five ready-made looks');
  const cloth = list('var CURTAIN_MATS = [', '], RUG_MATS'), rugs = list('RUG_MATS = [', '].map('), seats = list('var SEAT_MATS = [', '];');
  const kits = list('var KIT_MATS = {', '};'), floors = walls + list('var BIG_MATS = [', '];') + list('var FLOOR_MATS = ', '  ]);');
  const parquet = [...js.matchAll(/id: '(\w+)', g: 'parquet'/g)].map((m) => m[1]);
  assert.ok(parquet.length > 3 && rows.every((r) => !parquet.includes(r[3])), 'no look lays parquet in a hall: large porcelain or marble there (owner, 2026-12-27)');
  for (const r of rows) [walls, walls, floors, floors, seats, seats, seats, seats, seats, cloth, rugs, kits, kits].forEach((src, i) => assert.ok(src.includes(`'${r[i + 1]}'`), `a look names a material that exists: ${r[i + 1]}`));
}
assert.ok(js.includes("chosenCode('xm', ownX)") && js.includes('localStorage.setItem(XKEY, facadeCode())') && js.includes("u.searchParams.set('xm', facadeCode())") && js.includes('facadeGroup(t)'), 'the facade changes by its Revit colour, kept on this device and in the shared link');
assert.ok(js.includes("chosenCode('fm', ownF)") && js.includes('localStorage.setItem(FKEY, floorsCode())'), 'the chosen floors come back on this device and travel with the shared link');
for (const [, f] of js.matchAll(/ ph: '([a-z-]+)'/g)) assert.ok(existsSync(new URL(`../public/showcase/textures/${f}.jpg`, import.meta.url)), `material picture ${f}.jpg is there`);
assert.ok(js.includes('function isJoinery(o)') && js.includes('if (isJoinery(o) !== !!frames) return;') && js.includes('off the wall '), 'window and door frames keep their own colour, and curtains hang clear of the wall');
// the open plan throws no shadow of what is hidden (owner, 2026-12-26)
assert.ok(js.includes('function cutShadows()') && js.includes('if (o.userData.sunSeal) o.visible = S.walk;') && js.includes('ground.visible = S.walk || !outsideGround;') && js.includes('if (shadowDirty) { cutShadows(); renderer.shadowMap.needsUpdate = true; shadowDirty = false; }'), 'the floors above and the page outside the plot carry no shadow in the plan view');
assert.ok(js.includes('function warmMirrors()') && js.includes('warmMirrorsLate('), 'mirror and television shaders are prepared before the visitor walks');
assert.ok(js.includes('hg[3] > 0.3 && hg[3] < 1.4 ? Math.PI / 2 : hg[3]'), 'a leaf drawn at 45 degrees on the plan opens square');
assert.ok(js.includes('flip = d.x * sg.n.z - d.z * sg.n.x < 0;'), 'the skirting faces the room, not the wall');
assert.ok(js.includes('roomDaylight(); buildSkirting();') && js.includes('dayMap._in(probe.x, probe.z, y + 0.3)') && js.includes('v.y - ymin < 0.015'), 'skirting under low windows and in rooms the plan does not name');
assert.ok(js.includes("get('dayLo') || 0.84") && js.includes("get('dirK') || 0.14") && js.includes('gl_FragColor.rgb *= roomDepth(vDayW);'), 'rooms have depth: daylight fades from the windows and square walls differ in tone, without the AO pass');
assert.ok(!js.includes("lathe('soapPot'"), 'no stool, candle or towel of our own beside a bathtub');
assert.ok(js.includes('oldUpstands.forEach(function (ub) { dropTrisIn(ub, counterMeshes); });'), 'one marble upstand behind the basins: the one from Revit goes');
assert.ok(!js.includes('shrubGeo') && !js.includes('posts = scatter('), 'no small shrubs and no path lights are added to the yard');
assert.ok(js.includes('function tileWholeRooms()') && js.includes('!inTiled(mid0.x, mid0.z, sg.y + 0.1)'), 'a bathroom that Revit only names, and a washroom, is tiled on all its walls, without skirting');
assert.ok(js.includes('solids.push.apply(solids, liftPanels);'), 'closed lift doors stop the visitor');
assert.ok(js.includes('tvScreens(); hangPictures();') && js.includes('if (!rm && !roomTypeAt(mid.x, mid.y, mid.z)) return;'), 'pictures are hung once the furniture stands, indoors only');
console.log('PASS showcase presentation: every viewer id exists in the page; realism pass (relief and sheen, linen slub, grounded contact shadows, working AO, chairs clear at corners, softer bounce); 116 round two (walkable steps, stair by shape, pendant, court curtains, skirting at the floor, pantry cabinets, vanity basins, black TV, no wall stripes); no majlis seat under a TV, wardrobes to 2.80 m, the minimal ceiling; no double-click look, round curved walls, no rug in irregular rooms, facades in a grazing sun; tour, shared view, measuring, notes and versions wired in both languages; Revit room types win, the office roomTypes and tour pass through the build; the pre-publish check stops empty, oversized and too-heavy villas and warns on unnamed ones');

// Speed (2026-12-23): rays through a tree, shaders built side by side, no drawing at rest.
{
  const v = (await import('node:fs')).readFileSync(new URL('../public/showcase/showcase.js', import.meta.url), 'utf8');
  for (const [what, re] of [
    ['a mesh asked often gets its tree, and three still finds the hits', /slowRaycast\.call\(this, rc, out\); h = k;/],
    ['the tree follows a changed geometry', /c\.pv !== p\.version \|\| c\.ix !== ix \|\| c\.iv !==/],
    ['shader programs are started together', /warmThen\(shoot, function/],
    ['at rest the picture is still drawn four times a second', /now - lastDraw < 250/],
    ['a mild look up or down shifts the lens, walls stay upright', /camera\.rotation\.set\(s - down, -yaw, roll, 'YXZ'\); setShift\(-Math\.tan\(s\)\)/],
    ['a facade seen from close by stands straight (two-point perspective)', /if \(SHIFT_LENS && S\.two\) return Math\.max\(-LENS_MAX, Math\.min\(LENS_MAX, down\)\)/],
    ['the sun goes back to its place when the visitor moves', /if \(busy\) \{ restN = 0; sunBack\(\); \}/],
    ['a room opens with nothing filling the foot of the picture', /function footCrowd\(/],
    ['the shadow gap follows every wall, dropped ceilings too', /y - fy < \(dropped \? 1\.9 : 2\.3\)/],
    ['the shadow gap never holds up opening', /performance\.now\(\) - t0 < 10\) walk\(planes\[at0\+\+\]\)/],
    ['corners of the shadow gap are mitred', /where the two far edges meet/],
    ['the gap looks into its depth from the real eye (a basic material gets no cameraPosition)', /vGapE = -\(viewMatrix\[3\]\.xyz \* mat3\(viewMatrix\)\);/],
    ['the hidden light goes on along every wall of the room', /e\.r\.lit = true; todo\.push\(e\.r\);/],
    ['no sun creeps in under the ceiling', /seal\.castShadow = true;/],
    ['downlights are centred on the room and its tiles', /layoutSpots\(ceilingAbove\);/],
    ['a switched-off television shows the room, one screen at a time and not on every frame', /pilot\.status = 'ready'; tvScreens\(\);/],
    ['the television reflection is limited while walking', /if \(same \|\| \(u\.cam && now - u\.at < u\.gap\)\) return;/],
    ['phones and slow computers keep the plain sheen', /able = !PILOT_LOD1 && !aoBlocked;/],
    ['metals do not turn black at night', /metalNight\(\); if \(S\.walk && !S\.night\) aluTone\(outAmt\);/],
    ['a white window frame keeps its Revit colour outdoors', /var o = outAmt; aluTone\(o\);/],
    ['stepping over a low wall starts from outdoor ground', /!outdoorGround\(here\.object\)\) return false/],
  ]) if (!re.test(v)) { console.error('FAIL speed: ' + what); process.exit(1); }
  // two functions of one name in the same scope: the later silently replaces the earlier (it once stopped tap-to-walk)
  const seen = new Set();
  for (const m of v.matchAll(/^  (?:async )?function ([\w$]+)/gm)) {
    if (seen.has(m[1])) { console.error('FAIL showcase: two functions named ' + m[1] + ' in the viewer'); process.exit(1); }
    seen.add(m[1]);
  }
  console.log('PASS showcase speed: rays, shaders, rest, lens');
}
