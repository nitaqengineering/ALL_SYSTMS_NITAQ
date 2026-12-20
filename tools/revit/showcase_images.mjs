// NITAQ Showcase — the materials' images from Revit, carried inside the model file.
//
// Only a material whose name starts with "NQ" (NQ-Marble Crema, NQ Oak, nq_tile) brings its
// Appearance image into the presentation (user, 2026-12-20: "add materials from Revit"). Revit's
// library gives many materials an image nobody chose for the presentation (a 1.6 cm foil on "Wood",
// leathers on chairs), so the engineer marks the ones to show by their name.
// embedImages() appends each image once through push() (the model file's writer) and sets
// look.img = {off, len, type} and its real-world size look.sx, look.sy in metres.
import {readFile} from 'node:fs/promises';
import {extname} from 'node:path';

export const SHOW_IMAGE = /^\s*nq[\s_-]/i;
const TYPES = {'.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png'};
const MAX = 4 * 1048576;

export async function embedImages(withImage, push, log = console.log) {
  const at = new Map();
  let bytesIn = 0;
  for (const w of withImage) {
    if (!SHOW_IMAGE.test(w.look.name || '')) continue;
    const type = TYPES[extname(w.path).toLowerCase()];
    if (!type) { log(`material image skipped (not jpg/png): ${w.look.name}`); continue; }
    if (!at.has(w.path)) {
      let bytes = null;
      try { bytes = await readFile(w.path); } catch { log(`material image not found: ${w.look.name} (${w.path})`); }
      if (bytes && bytes.length > MAX) { log(`material image skipped (over 4 MB): ${w.look.name}`); bytes = null; }
      at.set(w.path, bytes ? {off: push(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.length)), len: bytes.length, type} : null);
      if (bytes) bytesIn += bytes.length;
    }
    const img = at.get(w.path);
    if (img) Object.assign(w.look, {img, sx: +(w.sx || 1).toFixed(4), sy: +(w.sy || w.sx || 1).toFixed(4)});
  }
  return {images: [...at.values()].filter(Boolean).length, bytes: bytesIn};
}
