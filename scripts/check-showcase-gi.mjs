// Self-check of the baked bounce light (tools/revit/showcase_gi.mjs): a 6 x 4 x 3 m room of solid walls with
// one 2 x 1.5 m window. Outside reads the open sky, inside is dimmer, the light falls away from the window,
// the probe grid covers the room and the packed bytes have the size the viewer expects.
import {bakeGI} from '../tools/revit/showcase_gi.mjs';

const fail = (m) => { console.error('FAIL showcase bounce light: ' + m); process.exit(1); };
// a box as Revit exports a solid: faces pointing out; viewer axes in mm (x, height, z)
function box(p, i, a, b) {
  const v = [[a[0], a[1], a[2]], [b[0], a[1], a[2]], [b[0], b[1], a[2]], [a[0], b[1], a[2]], [a[0], a[1], b[2]], [b[0], a[1], b[2]], [b[0], b[1], b[2]], [a[0], b[1], b[2]]];
  const f = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [3, 7, 6, 2], [0, 4, 7, 3], [1, 2, 6, 5]];
  const base = p.length / 3; v.forEach((q) => p.push(...q));
  f.forEach(([q, r, s, t]) => i.push(base + q, base + r, base + s, base + q, base + s, base + t));
}
const p = [], i = [];
box(p, i, [-200, -200, -200], [6200, 0, 4200]);      // floor slab
box(p, i, [-200, 3000, -200], [6200, 3200, 4200]);   // roof slab
box(p, i, [-200, 0, -200], [0, 3000, 4200]);         // west wall
box(p, i, [0, 0, 4000], [6000, 3000, 4200]);         // north wall
box(p, i, [0, 0, -200], [6000, 3000, 0]);            // south wall
// east wall with a window 2 m wide (z 1000-3000), sill 0.9 m, head 2.4 m
box(p, i, [6000, 0, -200], [6200, 3000, 1000]);
box(p, i, [6000, 0, 3000], [6200, 3000, 4200]);
box(p, i, [6000, 0, 1000], [6200, 900, 3000]);
box(p, i, [6000, 2400, 1000], [6200, 3000, 3000]);
const mesh = {buckets: {'wall|240,240,240|0|': {p, i}, 'furn:1:equipment|20,20,20|0|': {p: [0, 0, 0, 1, 0, 0, 0, 1, 0], i: [0, 1, 2]}}};
const g = bakeGI(mesh, {rays: 64, bounces: 2});
if (!g) fail('nothing baked');
const [nx, ny, nz] = g.n;
if (g.bytes.length !== nx * ny * nz * 18) fail('packed size ' + g.bytes.length);
if (g.stats.tris !== i.length / 3) fail('furniture must not be traced (' + g.stats.tris + ' triangles)');
const at = (x, y, z, d) => { // light along direction d at a point (mm), as the viewer reads it
  const ii = Math.round((x - g.o[0]) / g.s), jj = Math.round((y - g.o[1]) / g.s), kk = Math.round((z - g.o[2]) / g.s);
  const q = (((d * ny + jj) * nz + kk) * nx + ii) * 3, v = (g.bytes[q] + g.bytes[q + 1] + g.bytes[q + 2]) / 3 / 255;
  return v * v * g.scale;
};
const near = at(5250, 1750, 2000, 0), far = at(750, 1750, 2000, 0), up = at(3000, 3250, 2000, 2);
if (!(up > 0.8)) fail('open sky above the roof reads ' + up.toFixed(3));
if (!(near > far * 1.5)) fail(`light does not fall away from the window (near ${near.toFixed(3)}, far ${far.toFixed(3)})`);
if (!(far > 0.003)) fail('the far side of the room gets no bounce (' + far.toFixed(4) + ')');
if (!(near < up)) fail('inside is as bright as the open sky');
console.log(`PASS showcase bounce light: sky ${up.toFixed(2)}, by the window ${near.toFixed(3)}, far wall ${far.toFixed(3)}, ${g.stats.probes} probes in ${g.stats.totalMs} ms`);
