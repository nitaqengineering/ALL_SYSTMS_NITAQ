# Showcase photo textures

Colour maps from ambientCG (https://ambientcg.com), licensed CC0 1.0 (public domain).
Downloaded 2026-12-12 as the 1K-JPG packs; only the colour map is kept, saved as a
1024 x 1024 JPEG (the oak scan, 1024 x 512, is stacked twice to make it square).

| File | ambientCG asset | Used for |
|---|---|---|
| marble-floor.jpg | Marble012 | Warm white marble floor, 120 x 120 slabs |
| marble-tops.jpg | Marble014 | Marble tops and the honed stair marble |
| travertine.jpg | Travertine009 | Travertine |
| oak.jpg | Wood095 | Honey oak (doors, woodwork, cabinets, decks) |
| linen.jpg | Fabric036 | Linen and upholstery |
| leather.jpg | Leather035D | Leather |
| plaster.jpg | Plaster001 | The limewash on interior walls |
| carpet.jpg | Carpet012 | Rugs (512 x 512) |

The `*-relief.jpg` files (512 x 512, downloaded 2026-12-26) are packed from the NormalGL and
Roughness maps of the same assets: red and green the slope of the surface, blue its roughness
around the middle grey. `carpet-relief` is Carpet012, `linen-relief` Fabric036, `leather-relief`
Leather035D, `marble-tops-relief` Marble014, `oak-relief` Wood095, `plaster-relief` Plaster001.

The viewer brings each scan to the average colour of the pattern it replaces, so the
finish scheme's tones stay as approved (see `photoUpgrade` in `showcase.js`).
