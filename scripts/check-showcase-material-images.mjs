// Self-check of the materials' images from Revit (tools/revit/showcase_images.mjs): only a material named
// NQ... brings its image, each image is stored once, a missing or unsupported file is skipped, and the
// image bytes come back unchanged after the upload packing (showcase_publish.mjs packModel) and the
// viewer's unpacking (showcase.js unpackModel).
import {mkdtemp, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {gunzipSync} from 'node:zlib';
import {embedImages, SHOW_IMAGE} from '../tools/revit/showcase_images.mjs';
import {packModel} from '../tools/revit/showcase_publish.mjs';

const fail = (m) => { console.error('FAIL showcase material images: ' + m); process.exit(1); };
const dir = await mkdtemp(join(tmpdir(), 'nq-img-'));
try {
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 0xff, 0xd9]); // a stand-in, never decoded here
  await writeFile(join(dir, 'crema.jpg'), jpg);
  await writeFile(join(dir, 'notes.txt'), 'x');
  for (const [name, show] of [['NQ-Marble Crema', true], ['nq oak', true], ['NQ_tile', true], ['Marble', false], ['NQUEEN', false], ['Wood', false]]) {
    if (SHOW_IMAGE.test(name) !== show) fail(`"${name}" should ${show ? '' : 'not '}show its image`);
  }
  // the model file's writer: 4-byte aligned parts, as showcase_build.mjs packMesh
  const parts = [Buffer.alloc(8, 7)]; let offset = 8; // stand-in bucket bytes first
  const push = (u) => { const b = Buffer.from(u.buffer, u.byteOffset, u.byteLength), pad = (4 - b.length % 4) % 4; parts.push(b); if (pad) parts.push(Buffer.alloc(pad)); const at = offset; offset += b.length + pad; return at; };
  const looks = {a: {name: 'NQ-Marble Crema'}, b: {name: 'NQ floor 2'}, c: {name: 'Wood'}, d: {name: 'NQ gone'}, e: {name: 'NQ text'}};
  const logs = [];
  const r = await embedImages([
    {look: looks.a, path: join(dir, 'crema.jpg'), sx: 1.2, sy: 0.6},
    {look: looks.b, path: join(dir, 'crema.jpg'), sx: 0.6},
    {look: looks.c, path: join(dir, 'crema.jpg'), sx: 1},
    {look: looks.d, path: join(dir, 'missing.jpg')},
    {look: looks.e, path: join(dir, 'notes.txt')},
  ], push, (m) => logs.push(m));
  if (r.images !== 1) fail(`one image stored once, got ${r.images}`);
  if (!looks.a.img || !looks.b.img || looks.a.img.off !== looks.b.img.off) fail('two materials with one file share the stored image');
  if (looks.a.sx !== 1.2 || looks.a.sy !== 0.6 || looks.b.sy !== 0.6) fail('real-world size from Revit');
  if (looks.c.img) fail('a material not named NQ keeps the proposed finish');
  if (looks.d.img || looks.e.img || logs.length !== 2) fail('a missing file and a non-image are skipped with a note');
  if (looks.a.img.type !== 'image/jpeg' || looks.a.img.len !== jpg.length) fail('type and length');
  // upload packing then the viewer's unpacking give the same bytes back
  const raw = Buffer.concat(parts), mesh = {buckets: []};
  const z = gunzipSync(packModel(raw, mesh)), n = z.length >> 1, out = Buffer.alloc(z.length);
  for (let i = 0; i < n; i++) { out[2 * i] = z[i]; out[2 * i + 1] = z[n + i]; }
  if (z.length & 1) out[z.length - 1] = z[z.length - 1];
  if (!out.subarray(looks.a.img.off, looks.a.img.off + looks.a.img.len).equals(jpg)) fail('image bytes changed through upload packing');
  console.log(`PASS showcase material images: NQ names only, ${r.images} image stored once, bytes intact through the upload packing`);
} finally {
  await rm(dir, {recursive: true, force: true});
}
