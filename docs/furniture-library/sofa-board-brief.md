# NITAQ Furniture Library: sofa board (phase 2, board 1)

Eight sofa designs for approval. Each has a fixed code, a direction, dimensions and finishes.
The approved ones become GLB models for the Showcase viewer, placed at the Revit footprint
(position, size, orientation from the plan; only the look comes from the library).

Codes: `NQ-SOF-001..008` (one family per furniture type: SOF sofas, CHR chairs, TBL tables).
Catalogue V2 code kept alongside where a design continues it.

| Code | Name | Direction | W x D x H (seat) mm | Finishes | Catalogue V2 |
|---|---|---|---|---|---|
| NQ-SOF-001 | Low track-arm three-seater | Contemporary Luxury | 2800 x 1000 x 780 (430) | Linen, walnut plinth | NQ-FUR-001 |
| NQ-SOF-002 | Curved sofa | Contemporary Luxury | 2600 x 1100 x 760 (420) | Boucle | NQ-FUR-008 |
| NQ-SOF-003 | Modular sectional with chaise | Contemporary Luxury | 3200 x 2100 x 780 (430) | Linen | NQ-FUR-007 |
| NQ-SOF-004 | Exposed oak frame sofa | Warm Minimalism | 2400 x 900 x 760 (420) | Oak, linen cushions | — |
| NQ-SOF-005 | Deep low lounge sofa | Warm Minimalism | 2600 x 1150 x 700 (400) | Boucle | — |
| NQ-SOF-006 | Tight-back sofa on slim legs | Modern Classic | 2300 x 900 x 800 (440) | Cognac leather, bronze sabots | — |
| NQ-SOF-007 | Channel-tufted sofa | Modern Classic | 2400 x 950 x 820 (440) | Linen, walnut base | — |
| NQ-SOF-008 | Majlis seating run | Majlis | 3600 x 900 x 750 (380) | Linen, walnut base, brass inlay | NQ-FUR-001 (majlis) |

## Image rules (all eight alike, so the board reads as one collection)

- Studio product shot, front three-quarter view from the left, camera at seated eye height.
- Seamless warm off-white backdrop (#EEEDEA), soft natural daylight from the left, gentle floor shadow.
- 1:1, the sofa centred and filling about 80% of the width.
- No people, no text, no logos, no decor except what is listed, no borders, no watermark.

## Prompts (English, in the order: subject, setting, style, light, camera, ratio, avoid)

1. **NQ-SOF-001** Generate an image: a low contemporary three-seat sofa with slim track arms, three loose seat cushions and three back cushions in natural oatmeal linen with soft rounded seams, on a recessed dark walnut plinth; seamless warm off-white studio backdrop; quiet luxury product photography, realistic upholstery wrinkles and fabric texture; soft natural daylight from the left with a gentle contact shadow; front three-quarter view from the left at seated eye height, sofa centred; square 1:1; no people, no decor, no text, no logos, no watermark, no extra text, no borders.
2. **NQ-SOF-002** Generate an image: a curved contemporary sofa forming a gentle arc, one continuous rounded back and seat upholstered in cream boucle, low plinth hidden underneath; seamless warm off-white studio backdrop; quiet luxury product photography, realistic boucle loop texture; soft natural daylight from the left with a gentle contact shadow; front three-quarter view from the left at seated eye height, sofa centred; square 1:1; no people, no decor, no text, no logos, no watermark, no extra text, no borders.
3. **NQ-SOF-003** Generate an image: a modular sectional sofa with a chaise on the right, visible module seams, deep seat cushions and loose back cushions in warm greige linen, low recessed base; seamless warm off-white studio backdrop; quiet luxury product photography, realistic linen texture and soft cushion folds; soft natural daylight from the left with a gentle contact shadow; front three-quarter view from the left at seated eye height, sofa centred; square 1:1; no people, no decor, no text, no logos, no watermark, no extra text, no borders.
4. **NQ-SOF-004** Generate an image: a warm minimalist sofa with an exposed solid light oak frame, slatted oak sides and slim oak legs, thick loose seat and back cushions in ivory linen; seamless warm off-white studio backdrop; Japandi product photography, realistic oak grain and linen texture; soft natural daylight from the left with a gentle contact shadow; front three-quarter view from the left at seated eye height, sofa centred; square 1:1; no people, no decor, no text, no logos, no watermark, no extra text, no borders.
5. **NQ-SOF-005** Generate an image: a deep low lounge sofa sitting close to the floor, generously rounded arms and back, plump seat cushions, all upholstered in soft sand boucle; seamless warm off-white studio backdrop; warm minimalist product photography, realistic boucle texture and soft cushion volume; soft natural daylight from the left with a gentle contact shadow; front three-quarter view from the left at seated eye height, sofa centred; square 1:1; no people, no decor, no text, no logos, no watermark, no extra text, no borders.
6. **NQ-SOF-006** Generate an image: a modern classic tight-back sofa in cognac leather with a single bench seat cushion, slim sloping arms, on four slim tapered dark walnut legs with bronze sabots; seamless warm off-white studio backdrop; refined product photography, realistic leather grain with soft controlled sheen; soft natural daylight from the left with a gentle contact shadow; front three-quarter view from the left at seated eye height, sofa centred; square 1:1; no people, no decor, no text, no logos, no watermark, no extra text, no borders.
7. **NQ-SOF-007** Generate an image: a modern classic sofa with a vertically channel-tufted back and arms in light stone linen, tight seat, on a slim recessed walnut base; seamless warm off-white studio backdrop; refined product photography, realistic linen texture and stitched channels; soft natural daylight from the left with a gentle contact shadow; front three-quarter view from the left at seated eye height, sofa centred; square 1:1; no people, no decor, no text, no logos, no watermark, no extra text, no borders.
8. **NQ-SOF-008** Generate an image: a contemporary Gulf majlis seating run, a long low floor-level seat mattress with piped edges in natural linen, upright back cushions against the wall line, two round bolsters at the ends, on a low walnut base with a thin brass inlay line; seamless warm off-white studio backdrop; quiet luxury product photography, realistic linen texture; soft natural daylight from the left with a gentle contact shadow; front three-quarter view from the left at seated eye height, seating centred; square 1:1; no people, no decor, no text, no logos, no watermark, no extra text, no borders.

## Next, after approval

1. Approve, change or drop each design on the board.
2. Model each approved design as GLB (metres, origin at the floor centre of the back edge, +Z forward), PBR finishes from the shared material set, LOD0 15-25k triangles and a lighter LOD1.
3. Hook into the viewer in place of the current sofa body where the Revit footprint fits; keep the current builder as the fallback.
4. Then chairs (NQ-CHR), then tables (NQ-TBL), the same way.
