# Showcase performance baseline — 2026-12-12

Measurements use the visible in-app desktop browser and the local Node preview on port 4177. Each of the first three saved camera positions is sampled over 120 rendered frames with GPU synchronization. Calls and triangles include post-processing and any shadow redraws in the sampled render. The material count is the number of distinct materials on the visible scene graph. First interactive is elapsed time from navigation, including startup and dependencies.

| Villa | View | Draw calls | Triangles | Materials | Median (ms) | P95 (ms) | First interactive (ms) |
|---|---:|---:|---:|---:|---:|---:|---:|
| 116 | 1 | 428 | 470,490 | 519 | 9.0 | 11.7 | 6,303 |
| 116 | 2 | 618 | 618,716 | 519 | 9.5 | 12.6 | 6,303 |
| 116 | 3 | 366 | 410,394 | 518 | 7.4 | 9.1 | 6,303 |
| 4006 | 1 | 476 | 991,566 | 204 | 6.3 | 7.6 | 10,796 |
| 4006 | 2 | 726 | 1,510,191 | 204 | 12.7 | 17.5 | 10,796 |
| 4006 | 3 | 2,054 | 2,134,867 | 204 | 18.1 | 23.5 | 10,796 |
| 4067 | 1 | 1,666 | 1,458,570 | 181 | 11.1 | 15.4 | 8,746 |
| 4067 | 2 | 218 | 665,016 | 181 | 4.6 | 6.4 | 8,746 |
| 4067 | 3 | 1,652 | 1,394,790 | 182 | 10.5 | 12.1 | 8,746 |

| Budget | Phone | Desktop |
|---|---:|---:|
| Draw calls per frame, all passes | 400 | 1,200 |
| Visible triangles | 600,000 | 2,000,000 |
| Lights evaluated per pixel | 3 | 6 |
| Median walk frame | 22 ms | 10 ms |
| First interactive view | 4 s on 4G | 2 s |
| New programs when changing day/dusk/scheme | 0 | 0 |

Chrome emulation at 375×812 with 4× CPU slowdown is pending. A real-phone run is reserved for the owner. The live overlay is available in walk mode with `?debug&perf`.

## 2026-12-12 — المرحلة 1

المحاولة الأولى قللت تخصيص الذاكرة في حلقة الرسم؛ المحاولة الثانية شالت كمان السبوتات المطفية من حساب الإضاءة نهارًا. في 116 المدى نزل من 7.4–9.5 إلى 6.9–8.7 ms. في 4006 زاوية المعيشة ارتفعت من 18.1 إلى 24.2 ms مع تبدل حمل الرسم، فمعيار الأداء ما اتحققش واترجعت التعديلات. نتائج المحاولتين محفوظة برّه الريبو.

## 2026-12-12 — load time and phone pass (Claude, commits 694c3a0, 138bcc8, 57a1b1f)

**First interactive frame (desktop, local preview):**

| Villa | Before (Phase 0 baseline) | After |
|---|---:|---:|
| 116 | 6.3 s | 5.7 s |
| 4006 | 10.8–11.0 s | 7.1–7.7 s |
| 4067 | 8.7 s | 6.8 s |

Where the time went, 4006, from `__walk.perf().build`: the sanitary pass tested every mirror,
wall and counter in the house for each basin (now only the triangles within 2–3 m, copied once),
the furniture-in-front test of the curtains cast rays at every piece of furniture (now only at
pieces whose box meets the ray: 1136 → 734 ms, same curtains), and the idless-room pass read the
house triangles again for every level (now once). About 2.5 s of what is left is the first frame
itself: compiling 70–90 shader programs. That is the next target and is not touched yet.

**Phone, Chrome emulation 375×812 (Android UA, touch: the phone LOD is on), no CPU throttle.**
Each living, majlis, dining, kitchen and bedroom is viewed from its centre towards its farthest
corner, standing on that room's own floor. Calls and triangles are as `__walk.measurePerf()` reports.

| Villa | Rooms | Draw calls | Triangles (k) | Within budget? |
|---|---:|---:|---:|---|
| 4006 | 6 | 82–135 | 276–301 | yes |
| 116 | 8 | 55–431 (one kitchen view 579) | 95–373 | triangles yes; 2 views over 400 calls |
| 4067 before | 7 | 138–909 | 231–628 | no: 4 views over 400 calls, 1 over 600k triangles |
| 4067 after | 7 | 140–604 | 235–496 | triangles yes; 4 views still over 400 calls |

What changed for phones:
- Shelf decor: books and boxes are plain boxes, folded clothes a lighter rounded box, and any
  rounding of 2.5 mm or less is a plain box. Worst 4006 view: 869k → 572k triangles.
- Olive leaves lighter on phones only (desktop keeps its look).
- Door frames and hinges (4067: 417 separate meshes) and every built or library furniture piece
  are drawn as one mesh per material. Same triangles, same renders (pixel compare of 7 rooms of
  4067, old code against new: no pixel differs by more than JPEG noise), door wood switch works.

What is left over 400 calls (4067 kitchen and three bedrooms, 116 one kitchen view): about 40% of
the calls in those views are things on the floor above, drawn behind the ceiling. Hiding other
floors' furniture while walking would bring them under budget, but it would also hide what is
seen up a stair or through a double-height space, so it needs the owner's decision. The rest is
the Revit building itself (per category and material), a separate piece of work.

## 2026-12-12 (later) — phones draw only the floor you walk on (owner's choice)

The owner chose speed on phones: while walking on a phone, furniture, kitchens, curtains,
chandeliers, raw Revit furniture and door frames on the other floors are not drawn (they come back
when you change floor or leave walk mode; desktop and the orbit views draw everything). The price:
looking up a stair or a double-height space on a phone, the other floor's furniture is missing.
Once the library is in, a piece's sub-groups (a dining set's chairs) also merge into one mesh per
material (not beds and nightstands; same triangles, same desktop renders on 7 rooms of 4067).

Draws per room on a phone, counted on one frame (scene draws only, no post passes):

| Villa | Before | After |
|---|---|---|
| 4067 | living 146, kitchen 590, bedrooms 139 / 174 / 529 / 458 / 469 | 136, 424, 103 / 135 / 383 / 297 / 227 |
| 116 | living 433, kitchen view 579 (per `measurePerf`) | 271, 475; all other 11 rooms 50–212 |

Left over 400: 4067's kitchen (424) and one 116 kitchen view (475). Both look across their own
open-plan ground floor; what is left there is the Revit building itself (walls, floors, ceilings
per category and material).

## 2026-12-12 (later) — the kitchens left over 400

Phone emulation, walking, draw calls on one frame (`drawCount`), library loaded:

| Villa | Before | After |
|---|---|---|
| 4067 | living 136, kitchen 424, bedrooms 103/120/311/221/193 | living 118, kitchen 317, bedrooms 103/114/281/211/189 |
| 116 | kitchen view 458 | living 196, majlis 163, bedroom 179, living 101, kitchens 351/86/50, bedrooms 112/69/97/111/89, living 110 |

What did it:
- Built kitchen runs (~50 parts each) merge per material like furniture pieces.
- A door leaf's roses and levers merge into one mesh (they swing together); door leaves join the phone floor cull.
- After the library loads, furniture merges across pieces: 116's majlis is 61 modules whose parts all
  differ in material inside one module, so nothing merged before. One group per floor (pieces up to one
  storey tall), one mesh per material per 6 m cell. The pieces stay as empty groups with their tags.

Checked: `__walk.audit()` ok on 116, 4006 and 4067; triangles unchanged (116 1,013,402; 4006 1,294,627;
4067 1,167,423); renders of every room view in 116 and 4067 against the previous code match except
one-pixel edges (door leaves held closed while rendering, since a swinging door changes the picture).

## 2026-12-23: load, walking and rest

Measured on villa 4067 (development PC, local server, desktop pane about 930 px wide). Not measured on a real phone.

| | before | after |
|---|---|---|
| first interactive frame | 30.6-35.1 s | 5.8-6.0 s |
| furniture library in place | 59-68 s | 8.0 s |
| `buildShelfDecor` (five desks) | 18-20 s | 0.45 s |
| pause on entering the walk | about 3.2 s | about 0.5 s |
| rays per walking frame | 9.4 ms | 0.5 ms |
| draw calls per second, standing still indoors | about 21,500 | about 630 |

- Fast rays: a box tree per mesh picks the triangles, three's own raycast tests them. The built scene was compared mesh by mesh with `?rays=old`: 1171 of 1171 the same.
- Shaders side by side (`warmStart`): programs are started together, then drawn when ready.
- At rest: drawn four times a second, after 16 sub-pixel shots averaged into one smoother picture.
- Switches for comparing: `?rays=old`, `?warm=off`, `?idle=off`, `?rest=off`.
- Still open: about 3 s of synchronous scene building, the 2x furniture (SK-MJ01 is 3.7 MB), a real phone.

## 2026-12-24: the picture (realism pass, reviewed with GPT)

Looked at on villa 4067 by day and night, desktop pane, and with the phone models; not on a real phone.

- Less filter: no colour fringing, half the split toning, saturation 1.06, less sharpening, grain and day bloom.
- Corner lines are a hint while walking (0.12-0.24, were 0.28-0.8); the model view keeps them firm. The shadow gap is a warm grey.
- True verticals: up to about 11 degrees up or down the lens shifts instead of the camera tilting (`?shift=off`).
- Standing still: each of the averaged shots takes the sun from another point of its disc (`?sunDisc=0` off) and new
  contact-shade samples. About 4 ms more a shot on the development PC, nothing while moving, off on phones (sun only).
- Room cards: the picture starts clear of a plant or table at the lens (`footCrowd`).
- Calmer plaster and fabric relief, thinner curtains.
- Villas with the hidden LED and the baked bounce (a private local copy of 4067 was baked to judge it): the bake now leads by
  day (`giEnv` 0.5, `giKey` 0.35, `giK` 1.1, `giEx` 1.05, `giSat` 0.35), so cushions and curtains no longer melt into the wall. GPT's full
  values (no diffuse from the room picture, paint light 0.08) turned the white walls dark beige and were not taken; nor was
  shooting the room picture under a fixed sky, as swapping the environment twice a face costs program checks for little.
  Villas without the bake and the night are unchanged. The bake takes about 5 minutes for a plot of 37 x 50 m at export.
- Sofas made longer or turned into an L: the arm is cut on a straight line with a closed end (`clipAtX`), sections meet edge
  to edge, and the return is placed by the body's depth, not the hanging throw's.

## 2026-12-24, evening: burnt and pale (the owner on the realism pass)

Measured on 4067, living room (luminance of 255; 5th percentile / median / share above 235): before the pass 126 / 187 / 1.7%,
after it 146 / 203 / 3.1%. The eye was opened from 0.70 to 0.86 while the curve stayed weak and the saturation dropped.

- Rooms by day use their own curve (`roomCurve`, `?gP`, `?gD`): steeper just under the walls' light, white ends at 0.97. Outdoors 60% of it.
- Exposure 0.82, window sun 2.8, paint and ceiling self-light 0.17 / 0.28, fixed fill 0.35, room picture 1.0, day bloom 0.08.
- The baked bounce of the hidden-LED villas also lit the outdoors, on top of sun and sky: it burnt the paving and facade. Now indoors only.
- After GPT's review: a third to half less yellow in the LED look, darker ceiling lift; contact shade 0.8 drew a smear behind the sofas and stays 0.65. The deck is a little weathered.
- To tune live with `&debug`: `__walk.look({ex, sun, piv, deep, ...})`.

## 2026-12-24, night: a television that is off (the owner: some reflection and shine)

Dark glass took only 15% of the room's light picture, so every screen read as a black hole. `tvScreens` finds each one (Revit's, the built one),
covers its uneven edges with one straight pane in a thin frame, and `tvLive` draws the room into the nearest one within 6.5 m.

- One redraw costs about 9 ms on the development PC (4067), so walking redraws it about 15 times a second, beside a mirror 8, standing still once a second.
- Phones, and computers where the contact shade was switched off for speed, show a plain soft sheen instead. `?tv=0` turns it all off.
- A screen must be a filled upright panel, 0.6-3 m wide, wider than tall, at most 16 cm thick; anything else keeps its plain material.

## 2026-12-24, late: the proposed ceiling (the owner: always a shadow gap along the walls)

The idea is unchanged (one flat plane, slim black tracks, a hidden warm LED); the gap itself was a flat strip along the rooms' outlines,
missing in the living room (ceiling above the 6.2 m search), on some majlis walls, and in pieces in the kitchen.

- `shadowGapRuns` walks every upright wall face on every storey under its ceiling, dropped ceilings too: 391 runs, 637 m on 4067. 1.3-2.4 s in
  slices of 10 ms after the model is built, so opening does not wait. None on terraces, none with the original Revit ceiling.
- `gapMaterial` draws depth (4 cm wide, 7 cm deep) on one strip. three.js r128 sends a basic material no `cameraPosition`: the eye comes from `viewMatrix`.
- The LED starts in the main rooms and goes on along touching walls to the next outside corner (a room grown from its label can stop short of its walls).
- The sun crept in under ceilings (the slab's shadow is taken from its underside, a texel is 2.5 cm): an unseen strip 5 cm above each wall's top closes it.
- `layoutSpots`: downlights centred per room, in the middle of every second 60 cm tile of a dropped ceiling.
- `&debug`: `__walk.gaps` = the runs, ray count and ms.

## Straight lines (two-point perspective), 2026-12-24

The switch "خطوط مستقيمة (Two-Point)" (on by default, remembered in `nitaq.two`) keeps the camera level and
slides the lens instead of tilting it, up to `LENS_MAX`, so a facade seen from close by stands straight. Outside
(orbit) it applies near the horizon and fades out as the view rises. Off: the earlier mild shift.
