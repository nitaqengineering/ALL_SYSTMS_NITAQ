# NITAQ Showcase: development plan (furniture leap + full code review) · 2026-12-11

Written by Claude after a read-only review of this working copy (main 470eda5 + uncommitted work),
for Codex to execute. The user approves every phase result (before/after renders) and every push.
Same rules as docs/SHOWCASE-HANDOFF.md: audit ok:true, npm run check passes, dated log entry,
no villa data or keys in git, Revit read-only.

## Measured starting point (villa 116, walk mode, desktop RTX 3070, 2026-12-11)

| What | Now | Why it matters |
|---|---|---|
| Visible meshes (≈ draw calls per pass) | 2,580 (3,303 total) | Phones choke on draw calls long before triangles. Shadow + SSAO passes multiply it. |
| Visible triangles | 1.13 M | Fine on desktop, heavy on mid phones. |
| Materials | 764 | Many near-duplicates; each distinct program costs compile time and state changes. |
| Lights on by day | 4 directional (1 shadow) + hemisphere + **8 SpotLights** | Every MeshStandardMaterial evaluates every light per pixel. |
| Lights at dusk | + **41 PointLights** (now `visible=false`) | 50+ lights per pixel is unusable on phones; toggling them recompiles shaders (hitch). |
| showcase.js | 678 KB (213 KB gzip), 9,080 lines, one IIFE | Parse/compile time on phones; hard to review; one error stops everything. |
| Furniture library | 9.7 MB, 83 GLB; used: straight sofas, single armchairs, dining chairs, beds, some tables | 8 kitchen + 3 storage GLBs are never used. |
| Cloud model of 4067 | 2.8 MB unpacked (user's button predates packModel) | Re-installing the button gives 0.83 MB. |
| Self-check | ok:true on 116 / 4006 / 4067 (18 checks) | Keep it green at every step. |

Not measured yet (do it in Phase 0): real frame time on a phone, load time per stage, GPU time.

## Phase 0 — Baseline and harness (do first, no visual change)

1. Finish or park today's uncommitted work (video button, photo ratio, camera route, bloom/AO, tiles).
   Tiles review from Claude: the wood streaks are gone, but grout is now invisible and there is no
   sheen, so tiles read as paint, and the colour is grey-khaki. Grout a shade darker and visible
   (~3 px at 1024), roughness 0.15–0.25, higher envMapIntensity than paint, slight per-tile tone
   variation, a warmer lighter base.
2. Add `__walk.perf()` (debug only) returning: `renderer.info.render.calls`, triangles, programs,
   geometries, textures, visible meshes, lights by type, JS heap, and the median / p95 of 120 frames
   timed with a GPU sync (`gl.finish()` or a 1-pixel `readPixels`) in walk mode at three fixed views.
3. Load timeline marks (`performance.mark`): data fetch, model download, unpack, geometry build,
   furniture build, library GLBs ready, first interactive frame. Show them in `__walk.perf()`.
4. Record a baseline table in `docs/SHOWCASE-PERF.md` for 116, 4006, 4067: desktop, Chrome mobile
   emulation (CPU 4x slowdown), and one real phone run by the user (send them `?debug&perf` link
   that shows the numbers on screen). Measure only in a visible tab: a hidden tab runs at ~2 fps.
5. Budgets to hold from now on (write them into the doc and into a check):

| Budget | Phone | Desktop |
|---|---|---|
| Draw calls per frame (all passes) | ≤ 400 | ≤ 1,200 |
| Visible triangles | ≤ 600 k | ≤ 2 M |
| Lights evaluated per pixel | ≤ 3 | ≤ 6 |
| Walk frame time (median) | ≤ 22 ms on a mid Android | ≤ 10 ms |
| First interactive view | ≤ 4 s on 4G | ≤ 2 s |
| Shader compile hitch when switching day/dusk/scheme | none (no new programs) | none |

## Phase 1 — Performance architecture (biggest risk, before adding furniture)

1. **Merge static geometry.** After the build, merge every static mesh per (level, material) with
   `BufferGeometryUtils.mergeBufferGeometries` (r128 examples). Keep separate only what moves or is
   picked: door leaves, walker colliders can use the merged meshes, labels/picking use room
   polygons. Keep section-cut caps working (merge the BackSide caps the same way).
   Target: 2,580 → ≤ 350 meshes. Re-run the audit: it reads `userData.bk`; keep a per-triangle
   bucket id attribute or a range table so the audit and `probeAt` still know the Revit material.
2. **Share materials.** Cache materials by a key (kind + colour + texture + roughness + flags); never
   clone per bucket. Target ≤ 120 materials. Dispose replaced materials/textures on scheme switch;
   check the heap stays flat after switching schemes 20 times.
3. **Instance repeats.** Dining chairs, balusters, spot fixtures, library pieces used more than once:
   `InstancedMesh` (one draw per asset per material).
4. **Lights.**
   - Day: keep sun (shadow) + hemisphere + one fill; drop the 8 SpotLights from per-pixel lighting.
     Fake their look with emissive fixtures and a soft light-pool decal on floor/wall.
   - Dusk: a fixed pool of 3 PointLights moved each 0.5 s to the 3 lamps nearest the camera, plus
     emissive lamps everywhere. The light count never changes, so no shader recompiles.
5. **Visibility in walk mode.** Hide levels not adjacent to the walker's level; hide exterior
   detail (site, gates, trees) when indoors and the nearest window is > 8 m away.
6. **Quality tiers.** Auto-pick from the first 2 s of frames (and `deviceMemory` / coarse pointer):
   - low: no SSAO, no Reflector, shadow map 1024, pixel ratio 1, LOD1 furniture;
   - mid: shadow 2048, nearest mirror only;
   - high: today's look.
   Show the tier in the settings panel; let the user override it.
7. **Per-frame hygiene.** No allocations in `frame()`: the mirror loop creates a `new THREE.Vector3`
   per mirror per frame (showcase.js frame(), mirror block); reuse temporaries. Re-place labels
   only when the camera moved. A check in `scripts/check-showcase-present.mjs` fails on `new THREE.`
   inside `frame()`.
8. **Loading.**
   - Split the 9k-line file into a core viewer + builders + debug/audit (debug loads only with
     `?debug`); keep plain scripts (no bundler) with one shared namespace, concatenated or ordered
     script tags, all stamped by `showcase-bump-version.mjs`.
   - Load SSAO/Bloom/Reflector scripts only when the tier needs them.
   - GLBs: meshopt compression (`EXT_meshopt_compression`, supported by r128 GLTFLoader with
     `setMeshoptDecoder`) and 512 px textures on phones. Fetch only the codes a villa uses (already
     so); preload them in parallel with the model, not after.
   - Re-install the user's Revit button so uploads are packed (0.83 MB instead of 2.8 MB), with
     the user's OK.

Acceptance: all budgets met on 116 / 4006 / 4067; audit ok:true; renders before/after identical
in look (pixel diff only from AA); a real phone run by the user.

## Phase 2 — Furniture quality leap ("بلوكات الفرش")

### 2.1 Know what is there
`__walk.furnitureReport()`: every Revit furniture element with family name, detected kind,
confidence, size, room, and its path: **library**, **builder** (procedural) or **raw** (the Revit
block left as is). Write the result per villa into the doc. Raw pieces in living spaces are the
first thing that breaks realism: target 0 raw pieces for known categories.

### 2.2 Recognition that does not depend on English family names
Replace the name regex (`redressKind`) by a classifier: name keywords (EN/IT/AR) + size + height
profile + room type → kind + confidence. Add an editable mapping file
`public/showcase/furniture/mapping.json` (family-name pattern → library code / kind) so the office
maps its own Revit families once. Unknown families are logged with their size so they can be mapped.

### 2.3 Library coverage, by how often the pieces occur
Order: connected seating → majlis → bedroom storage → living storage → dining tables →
kitchen → bathroom → outdoor.
- **L / U sectionals as modules** (end, middle, corner, chaise) composed along the Revit footprint;
  connected seating keeps the approved look but becomes library quality.
- **Majlis modules** (seat, back cushion, corner, bolster, base with inlay) in the approved
  ivory / mocha / camel palette — no navy.
- **Wardrobes** (hinged and sliding fronts, parametric width/height, handles, plinth).
- **TV / media unit, sideboard, console, nightstand, desk + chair.**
- **Dining tables** (rectangle, round, oval, by size) with the chair count from the family.
- **Kitchen**: wire the 8 existing NQ-KIT GLBs (base, wall, tall, island) as parametric modules
  (widths 30–120 cm) along the Revit counter; keep the rules: no wall cabinets over windows or the
  hob, doors kept clear.
- **Bathroom vanity set, mirrors, WC, bath** (replace the procedural ones where weaker).
- **Outdoor**: loungers, dining set, planters.
Asset rules: real size in metres, pivot floor-centre of the rear edge, +Z forward, LOD0 ≤ 20 k tris,
LOD1 ≤ 5 k, ≤ 300 KB LOD1, named material slots (`fabric_main`, `fabric_accent`, `wood`, `metal`,
`stone`) recoloured only in `libMaterials()`.

### 2.4 Fit without distortion
Uniform scaling stretches arms and legs. Use 9-slice scaling for sofas, cabinets, wardrobes and
tables: stretch only the middle bands, keep arms, legs, handles and corners at true size. Runs of
modules fill the Revit length; leftover < 10 cm goes to the middle module.

### 2.5 Coherent rooms
Pick one style set per room (seating + coffee/side tables + rug + lamp + plant + art) from the
scheme palette, seeded by the villa so a reload shows the same set. Rugs sized to the seating group
(front legs on the rug). Respect clearances (≥ 60 cm walkway, 15 cm off beds, never through doors).

### 2.6 Materials that read as real
Furniture fabrics, wood, leather and stone get small PBR maps (512 px, normal + roughness), not
only flat colour. Remember r128 reads hex colours as linear: the honey oak `#8C5C30` renders orange
(doors, kitchen fronts, coffee table). Try `#60452C` or lower saturation, and ask the user about
kitchen fronts (the earlier rule was white lacquer for doors and cabinets).

### 2.7 Checks for every furniture change (add them to `__walk.audit()`)
- No piece intersects a wall or another piece (bounding boxes, 2 cm tolerance).
- Each piece stays within its Revit footprint ± 5 cm and faces the Revit direction.
- Scale per axis within the asset's limits; no raw Revit block left for a known kind.
- Phone: total library download for the villa ≤ 3 MB.

Acceptance: contact sheets before/after per room type on 116 / 4006 / 4067, user approval per board.

## Phase 3 — Full code review: faults and slowness

1. **Error isolation.** Wrap each furniture piece and each builder in try/catch that logs the
   element id and goes on; one bad family must not stop the whole build. Add `errors` to the audit
   (must be 0). The model-load catch already logs (`showcase model:`); keep it.
2. **Run-once and re-entry.** Every builder runs once per load; scheme / language / level switches
   must not rebuild geometry or re-bind events. Check: switch scheme, language, level, day/dusk 20
   times → no new meshes, listeners or programs, flat heap.
3. **Context loss.** Handle `webglcontextlost` / `restored` (message + reload) — phones drop the
   context under memory pressure.
4. **Device paths.** iOS Safari (no `DecompressionStream` before 16.4: the fflate fallback must be
   tested), Android Chrome, orientation change, the virtual keyboard, very small screens (320 px).
5. **Network.** Retry the data/model fetch with backoff and a clear Arabic message; the signed model
   URL lasts 15 min — fetch it right after the data, never later.
6. **Dead weight.** Remove unused assets from what the page can load (keep files that are planned),
   unused debug code from the production path (debug module), old pilot flags no longer needed.
7. **Static checks** in `npm run check`: file size budgets (showcase.js parts, GLBs), no
   `new THREE.` inside `frame()`, no `console.log` outside debug, version stamp up to date.
8. **Review pass.** Read the whole viewer once top to bottom after the split and list findings in
   the doc (file:line, impact, fix), then fix in priority order: crashes, wrong output, slowness,
   cleanliness.

## Order of work and what to show the user

| Step | Deliverable for the user |
|---|---|
| 0 | Perf baseline table + phone numbers; tiles fixed (before/after) |
| 1 | Same look, faster: before/after frame times and load times on the phone |
| 2.1–2.2 | Furniture report per villa: what is library / builder / raw |
| 2.3–2.6 | One board per category (sofas, majlis, bedroom, storage, dining, kitchen, bath) with before/after renders, approved one by one |
| 3 | Review findings list and the fixes, audit with `errors: 0` |

Do one step at a time, keep the viewer releasable after each step, and ask before every push.
