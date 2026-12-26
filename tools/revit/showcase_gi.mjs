// Baked bounce light for the showcase viewer (phase 3 of the warm LED look, the owner's AI renders, 2026-12-20).
//
// A grid of light probes, one every 50 cm through the building, each holding the light that reaches it from six
// directions (+x, -x, +y, -y, +z, -z): sky through the windows and doors, then three bounces off walls, floors and
// ceilings. It is the soft light a real room has, bright beside a window, dimmer down a corridor, warm off a crema
// floor, that the viewer cannot work out while it draws. It does not depend on the sun's direction (the viewer picks
// that itself), so it is baked once at export.
//
// Only the building shell is traced (walls, floors, ceilings, stairs, doors, the site): furniture is 98% of the
// triangles and adds little to the light of a room; the viewer's contact shade (SSAO) covers it. Glass lets light in.
// Door leaves count as open (the viewer opens them as the visitor walks).
//
// Output: Uint8 RGB, order ((d * ny + j) * nz + k) * nx + i, value = sqrt(min(1, L / scale)) * 255,
// L the mean radiance over the cosine lobe of direction d, the open sky = 1.

const DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const srgb = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };

export function bakeGI(mesh, opts = {}) {
  let cell = opts.cell || 500; const rays = opts.rays || 128, bounces = opts.bounces ?? 3, t0 = Date.now();
  // --- triangles of the shell, with an albedo each (the viewer's own finishes for walls, ceilings and floors)
  const tris = [], alb = [];
  let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const [key, b] of Object.entries(mesh.buckets)) {
    const [grpKey, rgb, transp] = key.split('|'), grp = grpKey.split(':')[0];
    if (grp === 'furn' || grp === 'leaf' || +transp > 50) continue;
    const c = rgb.split(',').map(Number);
    const a = grp === 'wall' || grp === 'ceil' ? [0.80, 0.78, 0.74] : grp === 'floor' ? [0.70, 0.63, 0.52]
      : c.map((v) => Math.min(0.85, Math.max(0.05, srgb(v))));
    const p = b.p, ix = b.i;
    for (let t = 0; t < ix.length; t += 3) {
      for (let v = 0; v < 3; v++) for (let q = 0; q < 3; q++) {
        const x = p[ix[t + v] * 3 + q]; tris.push(x);
        if (x < lo[q]) lo[q] = x; if (x > hi[q]) hi[q] = x;
      }
      alb.push(a[0], a[1], a[2]);
    }
  }
  const nT = alb.length / 3;
  if (!nT) return null;
  const T = new Float32Array(tris), A = new Float32Array(alb);
  // --- grid over the building (the levels' rooms if given, else the shell), half a cell outside it
  const B = opts.bounds || {lo, hi};
  // every probe keeps its rays in memory: over MAX of them (a wide site) the grid gets coarser, or the export runs out of it
  const MAX = 100000, count = () => [0, 1, 2].reduce((m, q) => m * (Math.ceil((B.hi[q] - B.lo[q]) / cell) + 2), 1);
  while (count() > MAX) cell = Math.round(cell * 1.15);
  const o = [0, 1, 2].map((q) => Math.floor(B.lo[q] / cell) * cell - cell / 2), n = [0, 1, 2].map((q) => Math.ceil((B.hi[q] - o[q]) / cell) + 1);
  const [nx, ny, nz] = n, N = nx * ny * nz;
  // --- BVH: median split on the longest axis, 4 triangles a leaf
  const order = new Uint32Array(nT); for (let i = 0; i < nT; i++) order[i] = i;
  const cen = new Float32Array(nT * 3);
  for (let i = 0; i < nT; i++) for (let q = 0; q < 3; q++) cen[i * 3 + q] = (T[i * 9 + q] + T[i * 9 + 3 + q] + T[i * 9 + 6 + q]) / 3;
  const nb = [], nodes = []; // node: [minx,miny,minz,maxx,maxy,maxz], meta: left child or -(start+1), count
  const meta = [];
  function build(s, e) {
    const id = meta.length / 2; meta.push(0, 0);
    const bb = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let i = s; i < e; i++) { const t = order[i]; for (let v = 0; v < 3; v++) for (let q = 0; q < 3; q++) { const x = T[t * 9 + v * 3 + q]; if (x < bb[q]) bb[q] = x; if (x > bb[q + 3]) bb[q + 3] = x; } }
    nb[id] = bb;
    if (e - s <= 4) { meta[id * 2] = -(s + 1); meta[id * 2 + 1] = e - s; return id; }
    let ax = 0; const ext = [bb[3] - bb[0], bb[4] - bb[1], bb[5] - bb[2]]; if (ext[1] > ext[ax]) ax = 1; if (ext[2] > ext[ax]) ax = 2;
    const sub = Array.from(order.subarray(s, e)).sort((a, b) => cen[a * 3 + ax] - cen[b * 3 + ax]);
    order.set(sub, s);
    const m = (s + e) >> 1;
    const l = build(s, m); const r = build(m, e);
    meta[id * 2] = l; meta[id * 2 + 1] = r; // children: l and r (r is stored too, a node has two)
    return id;
  }
  build(0, nT);
  const NB = new Float32Array(nb.length * 6); nb.forEach((bb, i) => NB.set(bb, i * 6));
  const M = Int32Array.from(meta);
  // pre-shifted triangles for Möller-Trumbore
  const V0 = new Float32Array(nT * 3), E1 = new Float32Array(nT * 3), E2 = new Float32Array(nT * 3), NR = new Float32Array(nT * 3);
  for (let t = 0; t < nT; t++) for (let q = 0; q < 3; q++) {
    V0[t * 3 + q] = T[t * 9 + q]; E1[t * 3 + q] = T[t * 9 + 3 + q] - T[t * 9 + q]; E2[t * 3 + q] = T[t * 9 + 6 + q] - T[t * 9 + q];
  }
  for (let t = 0; t < nT; t++) {
    const ax = E1[t * 3], ay = E1[t * 3 + 1], az = E1[t * 3 + 2], bx = E2[t * 3], by = E2[t * 3 + 1], bz = E2[t * 3 + 2];
    let x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx; const l = Math.hypot(x, y, z) || 1;
    NR[t * 3] = x / l; NR[t * 3 + 1] = y / l; NR[t * 3 + 2] = z / l;
  }
  const stack = new Int32Array(128);
  let hitT = 0, hitTri = -1;
  function trace(ox, oy, oz, dx, dy, dz, tmax) {
    hitT = tmax; hitTri = -1;
    const ix = 1 / dx, iy = 1 / dy, iz = 1 / dz;
    let sp = 0; stack[sp++] = 0;
    while (sp) {
      const id = stack[--sp], b = id * 6;
      let t1 = (NB[b] - ox) * ix, t2 = (NB[b + 3] - ox) * ix, tn = Math.min(t1, t2), tf = Math.max(t1, t2);
      t1 = (NB[b + 1] - oy) * iy; t2 = (NB[b + 4] - oy) * iy; tn = Math.max(tn, Math.min(t1, t2)); tf = Math.min(tf, Math.max(t1, t2));
      t1 = (NB[b + 2] - oz) * iz; t2 = (NB[b + 5] - oz) * iz; tn = Math.max(tn, Math.min(t1, t2)); tf = Math.min(tf, Math.max(t1, t2));
      if (tf < Math.max(tn, 0) || tn > hitT) continue;
      const a = M[id * 2];
      if (a < 0) {
        const s = -a - 1, e = s + M[id * 2 + 1];
        for (let k = s; k < e; k++) {
          const t = order[k], q = t * 3;
          const e1x = E1[q], e1y = E1[q + 1], e1z = E1[q + 2], e2x = E2[q], e2y = E2[q + 1], e2z = E2[q + 2];
          const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
          const det = e1x * px + e1y * py + e1z * pz; if (det > -1e-9 && det < 1e-9) continue;
          const inv = 1 / det, sx = ox - V0[q], sy = oy - V0[q + 1], sz = oz - V0[q + 2];
          const u = (sx * px + sy * py + sz * pz) * inv; if (u < 0 || u > 1) continue;
          const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
          const v = (dx * qx + dy * qy + dz * qz) * inv; if (v < 0 || u + v > 1) continue;
          const tt = (e2x * qx + e2y * qy + e2z * qz) * inv;
          if (tt > 1 && tt < hitT) { hitT = tt; hitTri = t; }
        }
      } else { stack[sp++] = a; stack[sp++] = M[id * 2 + 1]; }
    }
    return hitTri;
  }
  // --- rays: a Fibonacci sphere, turned at random per probe so neighbours do not share their gaps
  const R = new Float32Array(rays * 3);
  for (let r = 0; r < rays; r++) { const y = 1 - 2 * (r + 0.5) / rays, s = Math.sqrt(1 - y * y), ph = r * 2.399963229728653; R[r * 3] = Math.cos(ph) * s; R[r * 3 + 1] = y; R[r * 3 + 2] = Math.sin(ph) * s; }
  let seed = 12345; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const kind = new Uint8Array(N * rays);      // 0 sky, 1 ground, 2 surface, 3 back face
  const hitCell = new Int32Array(N * rays), hitDir = new Uint8Array(N * rays), hitA = new Uint32Array(N * rays), dirs = new Float32Array(N * rays * 3);
  const valid = new Uint8Array(N), far = Math.max(nx, ny, nz) * cell * 2;
  const cellOf = (x, y, z) => {
    const i = Math.min(nx - 1, Math.max(0, Math.round((x - o[0]) / cell))), j = Math.min(ny - 1, Math.max(0, Math.round((y - o[1]) / cell))), k = Math.min(nz - 1, Math.max(0, Math.round((z - o[2]) / cell)));
    return (j * nz + k) * nx + i;
  };
  for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
    const c = (j * nz + k) * nx + i, ox = o[0] + i * cell, oy = o[1] + j * cell, oz = o[2] + k * cell;
    const a1 = rnd() * Math.PI * 2, ca = Math.cos(a1), sa = Math.sin(a1), tilt = (rnd() - 0.5) * 0.4, ct = Math.cos(tilt), st = Math.sin(tilt);
    let back = 0;
    for (let r = 0; r < rays; r++) {
      let dx = R[r * 3], dy = R[r * 3 + 1], dz = R[r * 3 + 2];
      let y2 = dy * ct - dz * st, z2 = dy * st + dz * ct; dy = y2; dz = z2;
      const x2 = dx * ca - dz * sa; z2 = dx * sa + dz * ca; dx = x2; dz = z2;
      const id = c * rays + r; dirs[id * 3] = dx; dirs[id * 3 + 1] = dy; dirs[id * 3 + 2] = dz;
      const t = trace(ox, oy, oz, dx, dy, dz, far);
      if (t < 0) { kind[id] = dy >= 0 ? 0 : 1; continue; }
      const q = t * 3; let nX = NR[q], nY = NR[q + 1], nZ = NR[q + 2];
      // Revit's faces point out of their solid: a probe inside a wall or a slab sees only their backs. Mirrored
      // groups turn some round, so the face is lit on the side it is seen from and only a share of backs counts
      if (nX * dx + nY * dy + nZ * dz > 0) { nX = -nX; nY = -nY; nZ = -nZ; back++; }
      const hx = ox + dx * hitT + nX * cell * 0.5, hy = oy + dy * hitT + nY * cell * 0.5, hz = oz + dz * hitT + nZ * cell * 0.5;
      kind[id] = 2; hitCell[id] = cellOf(hx, hy, hz);
      const ax = Math.abs(nX), ay = Math.abs(nY), az = Math.abs(nZ);
      hitDir[id] = ax >= ay && ax >= az ? (nX > 0 ? 0 : 1) : ay >= az ? (nY > 0 ? 2 : 3) : (nZ > 0 ? 4 : 5);
      hitA[id] = t;
    }
    valid[c] = back < rays * 0.3 ? 1 : 0;
  }
  const tTrace = Date.now() - t0;
  // --- light: sky first, then bounces; every probe holds 6 directions x RGB
  const SKY = [1.0, 1.0, 1.0], GROUND = [0.32, 0.29, 0.25];
  let L = new Float32Array(N * 18);
  const wsum = new Float32Array(N * 6);
  for (let c = 0; c < N; c++) for (let r = 0; r < rays; r++) { const id = c * rays + r; for (let d = 0; d < 6; d++) { const w = Math.max(0, dirs[id * 3] * DIRS[d][0] + dirs[id * 3 + 1] * DIRS[d][1] + dirs[id * 3 + 2] * DIRS[d][2]); wsum[c * 6 + d] += w; } }
  function fill(src) { // a probe inside a wall takes the mean of its open neighbours, so lookups next to walls read the room
    const out = Float32Array.from(src), ok = Uint8Array.from(valid);
    for (let it = 0; it < 4; it++) {
      const nok = Uint8Array.from(ok);
      for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
        const c = (j * nz + k) * nx + i; if (ok[c]) continue;
        const acc = new Float32Array(18); let cnt = 0;
        for (const [di, dj, dk] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
          const ii = i + di, jj = j + dj, kk = k + dk; if (ii < 0 || jj < 0 || kk < 0 || ii >= nx || jj >= ny || kk >= nz) continue;
          const cc = (jj * nz + kk) * nx + ii; if (!ok[cc]) continue; cnt++; for (let q = 0; q < 18; q++) acc[q] += out[cc * 18 + q];
        }
        if (cnt) { for (let q = 0; q < 18; q++) out[c * 18 + q] = acc[q] / cnt; nok[c] = 1; }
      }
      ok.set(nok);
    }
    return out;
  }
  for (let pass = 0; pass <= bounces; pass++) {
    const prev = pass ? fill(L) : null, next = new Float32Array(N * 18);
    for (let c = 0; c < N; c++) {
      for (let r = 0; r < rays; r++) {
        const id = c * rays + r, kd = kind[id];
        let lr, lg, lb;
        if (kd === 0) { lr = SKY[0]; lg = SKY[1]; lb = SKY[2]; }
        else if (kd === 1) { lr = GROUND[0]; lg = GROUND[1]; lb = GROUND[2]; }
        else if (!pass) continue;
        else { const h = hitCell[id] * 18 + hitDir[id] * 3, t = hitA[id] * 3; lr = A[t] * prev[h]; lg = A[t + 1] * prev[h + 1]; lb = A[t + 2] * prev[h + 2]; }
        for (let d = 0; d < 6; d++) {
          const w = dirs[id * 3] * DIRS[d][0] + dirs[id * 3 + 1] * DIRS[d][1] + dirs[id * 3 + 2] * DIRS[d][2]; if (w <= 0) continue;
          const q = c * 18 + d * 3; next[q] += lr * w; next[q + 1] += lg * w; next[q + 2] += lb * w;
        }
      }
      for (let d = 0; d < 6; d++) { const w = wsum[c * 6 + d] || 1, q = c * 18 + d * 3; next[q] /= w; next[q + 1] /= w; next[q + 2] /= w; }
    }
    L = next;
  }
  L = fill(L);
  // --- pack
  const scale = 1.0, bytes = new Uint8Array(N * 18);
  for (let d = 0; d < 6; d++) for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
    const c = (j * nz + k) * nx + i, dst = (((d * ny + j) * nz + k) * nx + i) * 3;
    for (let q = 0; q < 3; q++) bytes[dst + q] = Math.round(Math.sqrt(Math.min(1, L[c * 18 + d * 3 + q] / scale)) * 255);
  }
  let open = 0; for (let c = 0; c < N; c++) open += valid[c];
  return {bytes, n, o, s: cell, scale, stats: {tris: nT, probes: N, open, rays, traceMs: tTrace, totalMs: Date.now() - t0}};
}
