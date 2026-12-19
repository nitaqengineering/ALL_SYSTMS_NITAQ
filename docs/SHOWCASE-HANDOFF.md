# تسليم — العرض ثلاثي الأبعاد للفلل (NITAQ Showcase) · آخر تحديث 2026‑12‑12

> For the next AI assistant (Claude, ChatGPT/Codex or any other): read this whole file before changing
> anything. The user writes in Egyptian Arabic; answer in the same language and keep it simple.

## 2026-12-12 — Plan 2026-12 (docs/SHOWCASE-PLAN-2026-12.md): Claude took over when Codex's limit ran out

Branch `feat/showcase-plan-2026-12` in this folder, not pushed. Rollback tag `showcase-before-plan` (cca8e4f).

| Commit | What |
|---|---|
| 6dc5561, eded394 | Codex: Phase 0 (perf instrumentation, `docs/SHOWCASE-PERF.md`), `furnitureReport()`, `?oak=dark`, `?kitchen=white`, context-loss reload, fetch retry |
| f7f5a3b | Codex's uncommitted WIP saved as is (potted plant stand-ins, raw reasons in the report) |
| 694c3a0 | 4067's 15 potted plants appear (their elements have no geometry in the export; the stand-in no longer needs it). Load: `timed()` build timings in `perf().build`; sanitary, curtains and idless passes test only nearby triangles. 4006 first interactive 11.0 → ~7.5 s |
| 138bcc8 | Phones: plain-box books, lighter clothes, roundings ≤ 2.5 mm are plain boxes, olive leaves lighter on phones only. Curtains' furniture test only near the ray |
| 57a1b1f | `mergeStatic` / `mergeFurniture`: door frames (6 m cells) and every built or library furniture piece drawn as one mesh per material, after building and again after the library loads |
| a31620f | Phones draw only the walker's floor (`floorCull`); after the library, sub-groups merge into their piece |
| d0e2aff | Upper cabinets for Revit exports with categories, where the model has none (the owner, 2026-12-12): a module only where no model casework, hood or tall unit is in the way and never above a hob or hood; windows and the row rule as before |
| fccef63 | Photo materials (the owner, 2026-12-12, after comparing with a render video): CC0 ambientCG scans in `public/showcase/textures/` (marble floor and tops, travertine, oak, linen, leather, plaster; 1.1 MB, licence note there) replace the drawn patterns in the same textures, each brought to the drawn pattern's average colour; phones 512 px, desktops 1024; `?photos=off` shows the drawn ones; no draw-call change |
| 89e6190 | Room light (the owner, 2026-12-12, "work on the lighting"): walking by day, a cube picture of the room where the visitor stands (128 px, phones 64; one face a frame; every 1.2 m on desktops, only after stopping on phones; at once after a jump) becomes the environment through PMREM, so bounce light and reflections come from the room, not the sky; the fixed bounce lights step back (PROBE_K env 1.1, key 0.5, hemi 0.5; ?pkEnv/pkKey/pkHemi to tune, ?probe=off for the old light). Metals now read as metal (the steel hob and sink, brass handles were black against the dim sky); dark glosses keep a low reflection (colour x map average under 0.3). A TV drawn in the Revit model (arch, Display) is one black screen material for all its parts: its frame lay in the screen's plane and showed gold. Night and orbit unchanged |
| 20dc594 | Effects pass (the owner, 2026-12-12, "work on the effects"): the walk post chain (AO, bloom, grade, FXAA, finish) was already complete; it was tuned against 116's rooms. AO stronger and wider (strength 1.3, cap 0.42, radius 0.7, reach 0.005; was 0.65 / 0.24 / 0.4 / 0.0025): sofas shade the wall behind, furniture sits on the floor. Grade: contrast 0.6 (was 0.42) and a 0.035 black level, so the milky haze is gone. Tunable by URL: ?aoK ?aoCap ?aoR ?aoMax ?gC ?gL ?gS ?vig ?ex (indoor exposure, 0.7). Night and orbit checked |
| this commit | Window light and outdoor shadows (the owner, 2026-12-12, a picture of 116 from the way in: the canopy shaded nothing): the sun stood almost at the visitor's back, so every shadow fell behind its own object. aimSun now aims about 40 degrees off the back of the arrival view (SUN_OFF, ?sunOff), on the side that rakes the facades more, and at least 22 degrees off every facade normal; with no arrival it keeps the old 35-degree facade aim. Indoors the sun is 3.2 (was 1.1, ?sunIn): its patches through the glass read as real sun and the room probe carries their bounce. ?sunA / ?sunEl turn and raise the sun for tests |
| e0658e3 | Kitchens: built kitchen runs merge like furniture; a door leaf's roses and levers merge; leaves join the floor cull; after the library, furniture merges across pieces (one group per floor, `userData.level`, 6 m cells) |

Rules for whoever touches this next:
- A mesh that must stay on its own (it is moved, hidden or recoloured alone later) needs a key in its
  `userData` (any key except `merged`), a render hook, or a transparent material: `mergeable()` skips those.
  Material swaps by identity (door wood) and colour edits on materials (finish schemes) keep working.
- Measuring rooms on the right floor: click the floor in `#levels` before `__walk.place()`, which
  stands the walker on the selected floor (not on the room's floor).
- Each step was checked: `__walk.audit()` ok on 116, 4006 and 4067; vanities, wash spots, sanitary,
  mirrors and curtains the same as before the plan (1 mm rounding only); 64 PASS; renders compared.

Still open (details and numbers in `docs/SHOWCASE-PERF.md`):
1. Done the same day with the owner's OK: on a phone, walking one floor, the other floors' furniture,
   kitchens, curtains, chandeliers and door frames are not drawn (`floorCull`; desktop and orbit draw all).
   Every measured phone room is now under 400 draws (4067 kitchen 424 -> 317, 116 kitchen 458 -> 351).
   A part hidden for its own reason must be hidden through `applyRealFurniture`-style code that calls
   `floorCullReset()` first, or the floor cull may show it again.
2. The first frame takes ~2.5 s compiling 70–90 shader programs.
3. The plan's Phase 3 (code review) was not started. No real-phone run yet.

## 0. Continue here (Codex, 2026-12-06: Claude stopped at this point)

**Where the work is**
- Working copy: `C:\Users\younes\Documents\Codex\2026-11-27\agents-md-docs-showcase-handoff-md\showcase-release-13fd2b80`
  (branch `release/showcase-20261129`). Work here, not in `C:\Users\younes\Documents\Codex\2026-11-05\new-chat-2\NITAQ-GITHUB-READY`
  (an older checkout on `feat/showcase-walk` with someone's uncommitted changes: leave it alone).
- `main` = `origin/main` = this branch, all pushed and live on GitHub Pages
  (`https://nitaqengineering.github.io/ALL_SYSTMS_NITAQ/showcase/`). Publishing is a fast-forward:
  `git push origin release/showcase-20261129 && git push origin HEAD:main` — only after the user says so, every time.
- Commit as `git -c user.name="NITAQ Release" -c user.email="nitaq-release@users.noreply.github.com" commit`.
  Never stage `public/accounting/app.js` or `public/crm/app.js` (`npm run check` rewrites their line endings: `git checkout` them).

**Run it**
- Local server: `PORT=4176 node scripts/serve.mjs` from the working copy (PowerShell: `$env:PORT=4176; node scripts/serve.mjs`).
- Villas on this machine (git-ignored, never commit): `villa-116`, `villa-4006`, `villa-4067` in `public/showcase/data/`.
  Open `http://localhost:4176/showcase/?p=villa-4006&debug`, press the walk button (`#bWalk`), wait ~10 s.
- Owner links (cloud) work for uploaded villas: `.../showcase/?v=<token>` (Supabase `NITAQ_SHOWCASE`, §1 below). Never print a token or key in chat.

**The loop after every viewer change** (all of it, in order)
1. Edit `public/showcase/showcase.js` (and `index.html` if needed).
2. `node scripts/showcase-bump-version.mjs` (stamps `showcase.js?v=<hash>` into index.html; a stale hash = users see the old viewer).
3. Reload `?p=villa-4006&debug`, walk, and look: `__walk.frame(new THREE.Vector3(...eye), new THREE.Vector3(...at))`
   returns a 1200x800 JPEG data URL. To save renders to disk run `python tools/showcase-dev/receive-renders.py <folder outside public/>`
   and POST them (usage in the script). Check `__walk.audit()` → `ok: true` (§4.5). Try at least villas 4006 and 116.
4. Add a line to `scripts/check-showcase-present.mjs` for anything a later edit could silently undo.
5. `git add <files>` → `node scripts/update-manifest.mjs` (it hashes the STAGED files) → `git add FILE-MANIFEST.sha256`
   → `npm run check` (64 PASS, exit 0) → commit only if it passed (chain them with `&&`).
6. Add a dated section at the end of this file: what the user asked, what changed (exact values), what is still open.

**Traps already hit (do not repeat)**
- three.js r128 has no colour management: a hex in `new THREE.Color('#...')` is used as LINEAR. `#5C2C10` rendered
  mahogany/orange. Canvas textures are sRGB-decoded. Pick hexes with that in mind.
- `scripts/check-showcase-furniture.mjs` runs the source slice between `isMirrorMaterial` and `dressWetAndKitchen` with
  `new Function` and no three.js: never put `THREE.` code inside that slice.
- Paving/site meshes have no normals: keep `flatShading` on them (water went black without it).
- `triplanar(mat, tex, sx, sy)`: sx/sy are the texture span in METRES (1/1.2 drew 14x7 cm pavers).
- Library furniture (`public/showcase/furniture/catalog.json`) is generated by `tools/revit/build-furniture-library.py`:
  recolour it in `libMaterials()` in the viewer, not by hand-editing the JSON.
- The browser tool times out at ~45 s: split long renders into several calls.

**Open items (ask the user before starting any of them)**
- Beds: the cover is a flat slab (now ivory linen); a draped duvet mesh with a turn-down was proposed, not built.
- The TV sideboard in 4006's living room reads as a thin slab; rug fringes read as a ladder.
- Honey oak is `#8C5C30` (doors, frames, furniture). Codex's darker alternative `#60452C` if the user wants it deeper.
- 4006 ground floor: living/kitchen/entrance exist only as text labels (no room polygons), so the kitchen is not recognised.
- Bay-window plinth by the stair turned crema (stair stone range), §2.6.
- Reference images the user approved live outside git in the office folder
  `C:\Users\younes\Documents\Codex\2026-11-05\new-chat-2\NITAQ-GITHUB-READY\assets\images\`
  (`material-ref-*.jpg`, `door-ref-honey-oak-hallway.jpg`, `furniture-ref-living.jpg`, before/after sheets).
- Images: ChatGPT is not signed in in the built-in browser; Gemini is (NITAQ account). Claude in Chrome was not connected.

**Reviewing with GPT, as the user likes it**: render the thing (contact sheet), make one Gemini/ChatGPT photoreal reference
in the project palette, then run `codex exec --sandbox read-only -i <sheet> -i <reference> -o <out.md> - < prompt.md` asking for
exact values with file:line, apply, re-render the same views, show the user before/after.

## 1. الحالة الآن

- الفرع والنشر: شوف §0 فوق (المعلومات القديمة هنا عن `feat/showcase-walk` و`326cbbe` اتغيرت).
  - الرفع على GitHub محتاج موافقة المستخدم في كل مرة.
- **السحابة شغّالة**: مشروع Supabase اسمه `NITAQ_SHOWCASE` (ref `auusafbkxyntnfbyqfyp`، منطقة Tokyo).
  - المشروع على حساب Supabase **منفصل** عن حساب المكتب، والمستخدم عمله مخصوص لروابط الملاك.
  - **مفيش MCP لحساب ده.** الشغل عليه من الداشبورد في المتصفح، والمستخدم مسجّل دخول هناك.
- فيلا 4067 مرفوعة (version 2، المستخدم رفعها من زرار الريفت)، ورابط المالك شغّال على الموقع العام:
  `https://nitaqengineering.github.io/ALL_SYSTMS_NITAQ/showcase/?v=<owner-token>`
- **مفاتيح النشر المسجّلة:**
  - `Office admin PC`: جهاز المستخدم، والزرار عنده متثبّت.
  - `OMAR` و `MARWA`: ملفات التثبيت بتاعتهم في `dist/engineers/*.zip`، ولسه ما ثبّتوش.

## 2. إزاي بيشتغل

```
Revit (زرار pyRevit «تحديث العرض»)
  → tools/revit/showcase_export.py + showcase_export_mesh.py   (قراءة فقط من الموديل)
  → tools/revit/showcase_build.mjs                               (يجهّز <slug>.js + <slug>.bin)
  → tools/revit/showcase_publish.mjs upload                      (بمفتاح المهندس nsk_…)
  → Edge function showcase-publish  (يتحقق من بصمة المفتاح، يدّي روابط رفع موقّعة، يسجّل النسخة)
  → Storage bucket "villas" (خاص) + جداول showcase_villas / showcase_links / showcase_publishers
المالك يفتح  public/showcase/?v=<token>
  → Edge function showcase  (يرجّع بيانات الفيلا + رابط موقّع للموديل لمدة 15 دقيقة)
```

- **العارض:** كله في `public/showcase/showcase.js` (Three.js r128، حوالي 4200 سطر).
  - عنوان السحابة في `public/showcase/config.js`.
  - للتجربة محليًا: `http://localhost:4173/showcase/?p=villa-4067&debug`.
  - `window.__walk.frame(eye, at)` بيصوّر لقطة من مكان معيّن.
- **رابط الفيلا:**
  - اسم الفيلا (slug) بيتاخد من أول رقم في اسم ملف الريفت، والزرار بيسأل المستخدم يأكده.
  - نفس الاسم بيحدّث نفس الرابط. لو الاسم اختلف، بتتعمل فيلا جديدة برابط جديد.
- **الدوال:**
  - الكود في `showcase-cloud/supabase/functions/*/handler.mjs`، وده بيتختبر بـ `node scripts/check-showcase-cloud.mjs`.
  - النشر حصل كملف واحد من محرر الداشبورد (handler + index مدموجين)، ومعاه **Verify JWT = OFF**.
- **الـ migrations:** موجودة في `showcase-cloud/supabase/migrations/` (3 ملفات، واتطبّقوا كلهم).
  - التالت بيدّي `service_role` صلاحيات على الجداول، لأن مشاريع Supabase الجديدة ما بتديهاش تلقائي.
- **مفاتيح السحابة:**
  - الدوال بتقرا `SUPABASE_SECRET_KEYS` (مفاتيح `sb_secret_…` الجديدة، وبتتبعت في header اسمه `apikey` بس) أو المفتاح القديم.
  - فيه secret اسمه `SHOWCASE_ALLOWED_ORIGINS` = `https://nitaqengineering.github.io,http://localhost:4173`.

## 2.5 اللي اتعمل في العارض لحد دلوقتي (عشان ما يتعملش تاني ولا يتكسر)

- **الموبايل كأنه لعبة** (`index.html` جوه `@media(max-width:860px)`):
  - المجسّم ملّي الشاشة، وبيانات المشروع بتطلع في لوحة من تحت لما تدوس ⓘ.
  - شريط واحد رفيع تحت، والأدوار على جنب يمين الشاشة.
  - في التجوّل: دائرة تحكم شمال تحت (`#joy`)، والصباع التاني يسحب عشان يبص.
  - الخريطة والإعدادات ورا أزرار، وبيفتح واحد بس في المرة.
  - دوران فيه انزلاق، وصباعين للتقريب والتحريك، والكاميرا ما بتبعدش عن البيت، وضغطتين بيرجعوا للفيلا كلها.
  - تلميحات اللمس بتظهر مرة واحدة، وأسماء الغرف ما بتركبش على بعض.
- **المشي:**
  - السلم بيتطلع درجة درجة (`stepAt`): الخطوة لحد 35 سم، وما فيش وقوع أكتر من 40 سم.
  - الفتحات الصغيرة في الموديل (أقل من 12 سم) بيعدّي عليها.
  - أي حاجة أعلى من 1.1 م فوق الرجل بتتحسب سقف، مش عائق.
  - السرعة حقيقية مهما كان الموبايل بطيء (physics substeps)، وزرار الدور بيتغير لوحده وانت طالع.
- **التحميل:** شريط بيوضح النسبة. الرفع الجديد بيضغط الموديل حوالي 70% (`packModel` / `unpackModel`، وعليه اختبار في `check-showcase-cloud`). الموديل غير المضغوط لسه بيفتح عادي.
- **كارت واتساب** (Open Graph): الصورة `public/showcase/og.jpg`، وزرار «مشاركة» فوق، ورقم «تواصل مع نطاق» هو 0545246000.
- **الخامات** (اتفقنا عليها مع المستخدم):
  - **الأرضيات:** رخام أبيض بعروق في كل الأنظمة، بلون `#EAE6DF` مش أبيض صافي.
  - **المطبخ وحيطان المغاسل:** سيراميك من الأرض للسقف، وشريط المغسلة بيقف عند حيطان أوضتها (`maskWashAreas`).
  - **السلم:** رخام كريما مطفي `#9C8D77`، أغمق من أرضية الصالة. الهاندريل جوز، والقوائم برونز (`dressStairs`، اتعرف من خامة الريفت اللي اسمها فيه "stair").
  - **الخرسانة الظاهرة:** بتتلبّس جبس أوف وايت.
  - **حيطان الفراغ المزدوج:** لون دهان واحد.
  - **المجلس:** عاجي وموكا وجملي. **ممنوع الكحلي**، المستخدم شايفه خاطف النظر.
- **الصحي:** المرحاض بيتعرف بشكله وبارتفاعه على كل الحيطان حواليه، مش أقرب حيطة بس.
- **الكراسي:**
  - الكرسي اللي لوحده بياخد اتجاه الريفت (`ax`).
  - طقم السفرة بياخد عدد الكراسي ومقاس الترابيزة من اسم العائلة، وكل كرسي وشه لحرف الترابيزة.
- **أدوات الـ debug** (`?debug`):
  - `__walk.audit()` و `__walk.frame(eye, at)` (بيرجع صورة dataURL).
  - `__walk.chairs()` و `__walk.wash()` و `__walk.stepAt(x, z)`.
  - `__walk.probeAt(...)` بيقولك إيه خامة الريفت في نقطة معينة.

- **الفرش المتصدّر من غير ID في أوض النوم والصالات والمجالس** (`furnishIdless`، 2026‑11‑30، شغّال):
  - ده الاتجاه اللي المستخدم وافق عليه: المكان والمقاس والاتجاه من المسقط، والشكل بس هو اللي بيتغيّر.
  - الفرش اللي من غير ID بيتقسّم لقطع حسب لمسها للأرض (شبكة 5 سم، الخلايا بتتوصل جنب بعض بس، علشان كرسيين بينهم سنتيمترات يفضلوا قطعتين). الدور كله بيتقري، فالقطعة اللي معدّية حدود الأوضة بتفضل قطعة واحدة، ونوع الأوضة بيتاخد من اللي أغلبها واقف فيه.
  - كل قطعة بيتعرف نوعها من بصمتها وارتفاعاتها (`idlessKind`): سرير، أو قعدة، أو ترابيزة واطية لحد 60 سم ونسبتها مش أطول من 2.6 (علشان وحدة التلفزيون الواطية تفضل زي ما هي).
  - برّه أوض النوم، القطعة الكبيرة على ارتفاع قعدة بتتبني كنبة L أو U، مش سرير. في المجلس المراتب بتتقسّم أقصر علشان تغطي كل ضلع، وضل الأرضية بيتعمل لكل ضلع لوحده (`shadowRects`) بدل ما يغطّي السجادة كلها.
  - **4006:** كنبتين U في الدور الأرضي، وجلسات المجلس الأربعة، و٤ فوتيهات في صالة الدور الأول، كلهم بقوا مودرن في أماكنهم. 4067 ما فيهاش فرش صالات من غير ID.
  - **للفحص:** `__walk.idlessMap(i)` بيرسم خريطة ارتفاعات القطعة رقم i بالحروف.
- **قطع من كتالوج نطاق** (`Desktop/NITAQ_Furniture_Catalogue_V2.pdf`، 60 قطعة، 2026‑11‑30، **شغّالة افتراضيًا بعد موافقة المستخدم**، و`?cat=off` للمقارنة):
  - الكتالوج + `NITAQ_Furniture_Quality_Guide_AR.pdf` هما مرجع التصميم. المستخدم اختار نبدأ بالقطع اللي كانت بتفضل زي الريفت، والقطع الشغالة (كنب، سراير، سفرة) ما تتغيرش.
  - `caseKind` بيتعرف من البصمة والارتفاع ومدى قفل الجوانب (`closedness`): كونسول NQ‑FUR‑006 (77–95 سم، عمق أقل من 48)، بوفيه NQ‑FUR‑018 (77–95 سم، مقفول)، وحدة تلفزيون NQ‑FUR‑011 (35–60 سم، أطول من 1.6 م، مقفولة)، بنش NQ‑FUR‑022 (أوض النوم بس).
  - الكونسول والبوفيه ووحدة التلفزيون لازم يلاقوا حيطة ورا ضلعهم الطويل (`caseBack`، 40 سم)، وإلا القطعة بتفضل زي الريفت. المكتب على 75 سم بيفضل زي الريفت.
  - `buildCase` بيبني بخشب البيت (honey oak) مش الجوز الغامق اللي في الكتالوج، علشان يفضل متناسق مع باقي الخشب. **المستخدم وافق (2026‑11‑30): خشب البيت الفاتح، مش الجوز**، وده بينطبق على أي قطعة جاية من الكتالوج.
  - **4006:** البوفيه في صالة الدور الأرضي (2.68 × 0.64 × 0.79) بقى بوفيه الكتالوج. القطعة اللي في نص السجادة فوق فضلت زي الريفت. **4067:** ما فيهاش قطع من دول.
  - قطع الريفت اللي ليها ID وأساميها console/sideboard: مش متوصلة لسه، ما فيش منها في الفلتين.
  - الكونسول ممكن يقف من غير حيطة (ورا كنبة أو على سجادة): المستخدم طلب كونسول صالة الدور الأول في 4006 (1.24 × 0.40 على السجادة) يبقى مودرن.
- **ترابيزات القعدة والكومودينو** (2026‑11‑30، بعد ملاحظات المستخدم بالصور):
  - الترابيزة المستديرة القديمة (خشب فوق أسطوانة 60% من عرضها، على ارتفاع الريفت 75 سم) كانت ضخمة. دلوقتي `tableAt` بيبني ترابيزة الكتالوج NQ‑FUR‑004: بلاطة ترافرتين 4 سم على قاعدة خشب 40% من العرض. والمستطيلة بتفضل مستطيلة. الجانبية NQ‑FUR‑005: قرص حجر على عمود رفيع.
  - `tablePlan`: الترابيزات اللي بصماتها متداخلة طقم واحد (nesting). الأكبر في المساحة (مش الأعلى) بتبقى فوق بارتفاع أقصاه 42 سم (55 للجانبية)، واللي بعدها أوطى بـ 6 سم، والزينة على اللي فوق بس. في المجلس والصالة والنوم، أو أي مكان لو هي طقم. الترابيزة الواطية في الريفت بتفضل على ارتفاعها (4067: 25–30 سم).
  - ترابيزة صغيرة (≤ 75 سم) جنب سرير (≤ 45 سم) وورها حيطة بتبقى كومودينو `buildNightstand` بنفس شكل كومودينو السرير (لاكيه كريمي، درجين، مقابض نحاس). 4067: 12 كومودينو.
- **مكتبة فرش نطاق: لوحة الكنب 01** (2026‑11‑30، المستخدم اعتمد الـ 8):
  - اللوحة: `docs/furniture-library/sofa-board-brief.md`، والصور الأصلية (ChatGPT) في `assets/images/sofa-board/` في الريبو الرئيسي، والصفحة على claude.ai (خاصة بالمستخدم).
  - `tools/revit/build-furniture-library.py` (Python بدون مكتبات) بيولّد `public/showcase/furniture/sofas/NQ-SOF-00x/{model.glb, lod1.glb, metadata.json}` و`index.json`، ويضيف كل كود لـ `catalog.json`. LOD0 بين 7.8k و19k مثلث، وLOD1 بين 2k و8k. متر، نقطة الارتكاز في نص الضلع الخلفي على الأرض، الواجهة +Z. الخامات أدوار (upholstery / cushion / wood / metal / accent) والخشب دايمًا honey oak.
  - العارض: **الكنبة المنفصلة بس** (ضهر واحد مستقيم) بتاخد تصميم من المكتبة، NQ‑SOF‑001 افتراضيًا و`?sofa=NQ-SOF-00x` لتصميم تاني. **الكنب المتصل بيفضل زي ما كان** (قرار المستخدم 2026‑11‑30): المجلس بقعدته (`seatMajlis`)، والـ L بالـ sectional القديم، والـ U بالكود. NQ‑SOF‑003 و008 في المكتبة بس ومش متركّبين. الموبايل بيحمّل LOD1. أي قطعة مش داخلة في الحدود بتفضل بشكل الكود.
  - `catalog.json` بيتجاب بـ `cache: 'no-cache'` (كان المتصفح بيستخدم نسخة قديمة ومش شايف الكنب الجديد).
  - **4006:** مافيهاش كنبة منفصلة (الصالات U والمجلس متصل)، فما اتغيرش فيها حاجة. **4067:** مافيش كنبة صالة مستقيمة (اللي 0.96 × 2.44 ضهرها على الطرف القصير، شكلها شيزلونج).
  - `furniture/preview.html` بيعرض كل عناصر المكتبة من الـ GLB (`?lod=1` للموبايل). `window.__pilot.tried` (debug) بيقول كل كنبة اتجرّبت وإيه اللي اتحط.
- **مكتبة فرش نطاق: لوحة الكراسي 02** (2026‑11‑30، المستخدم اعتمد الـ 8):
  - `docs/furniture-library/chair-board-brief.md`، والصور في `assets/images/chair-board/` في الريبو الرئيسي. نفس المولّد بيبني `furniture/chairs/NQ-CHR-00x/` (LOD0 من 3.5k لـ 12k مثلث، LOD1 من 0.9k لـ 3.4k) ويضيفهم لـ `index.json` و`catalog.json`.
  - العارض: كل كرسي سفرة (`chairAt`) بقى جسم جوه إطار الكرسي، والموديل NQ‑CHR‑006 المنجّد بياخد مكانه بنفس المكان والاتجاه. المستخدم غيّره من 004 في 2026‑12‑04، وبعدها اشتكى إن الموديل شكله كرتوني. الموديل اتبنى من جديد على صورة اللوحة: صندوق قعدة بارتفاع 11 سم، والرجول طالعة من تحته، والضهر مايل 6° وطالع من القعدة، وبايبنج على حرف الضهر والقعدة، والقماش أغمق شوية (oatmeal). اتشال القضيب العائم اللي كان فوق الضهر، ولو عايز تصميم تاني: `?chair=NQ-CHR-004/005`. الفوتيه المنفصل (ضهر واحد، لحد 1.15 م) في الصالة → NQ‑CHR‑001، وفي أوضة النوم → NQ‑CHR‑003 (`?armchair=`). الفوتيه بيستحمل 25% فاضي في البصمة (أركانه مدوّرة). فوتيه لازق (3 سم) في قعدة تانية يعتبر جزء من كنب متصل ويفضل زي ما هو (4067: كنب أوض النوم موديولات 0.72 جنب بعض).
  - **4006:** 24 كرسي سفرة → NQ‑CHR‑006، والفوتيهين في صالة الدور الأول → NQ‑CHR‑001. **4067:** 8 كراسي سفرة → NQ‑CHR‑006، والموديولات فضلت. كرسي البار (007) وكرسي المكتب (008) و002 في المكتبة بس لحد ما يبقى في مكان واضح ليهم.
  - السيرفر المحلي: `.claude/launch.json` في الريبو الرئيسي فيه `showcase-release` (بورت 4176) بيشغّل نسخة العمل دي.
- **مكتبة فرش نطاق: لوحة الترابيزات 03** (2026‑12‑04، المستخدم اعتمد الـ 8):
  - `docs/furniture-library/table-board-brief.md`، والصور في `assets/images/table-board/` في الريبو الرئيسي (ومعاها `board/` اللي اتنشرت منه صفحة اللوحة). المولّد بيبني `furniture/tables/NQ-TBL-00x/` (LOD0 من 2.2k لـ 6.5k مثلث). خامات جديدة في الكتالوج: stone (ترافرتين)، marble (كلكتا)، lacquer.
  - العارض: كل ترابيزة بقت جسم جوه إطارها (`tableAt`)، والموديل بياخد مكانه في نفس البصمة والارتفاع، والزينة فوقها زي ما هي. جانبية (≤ 62 سم) → 004، قهوة مدوّرة أو مربعة → 002، بيضاوي → 001، مستطيلة → 003؛ سفرة مدوّرة → 006، مستطيلة → 005. الكومودينو (`buildNightstand`) → 007 وضهره للحيطة. الترابيزة بتتمط من 0.55 لـ 1.6 أفقي ومن 0.5 لـ 1.45 رأسي. المكتب (008) في المكتبة بس، لأن المكاتب بتفضل زي الريفت.
  - ترابيزة 002 الأسطوانة بتاعتها نص السطح، علشان ترابيزات الطقم المتداخل تبان طالعة من تحتها (الأول كانت 78% وكانت بتبلعها).
  - **4006:** 2 سفرة → 005، و10 كومودينو → 007، و11 ترابيزة طقم → 002، و1 مستطيلة → 003، و7 جانبية → 004. **4067:** 1 سفرة → 005، و12 كومودينو → 007، و9 طقم → 002، و3 مستطيلة → 003.
- **مكتبة فرش نطاق: لوحة غرفة النوم 04 ولوحة المطبخ 05** (2026‑12‑04، المستخدم اعتمد الاتنين):
  - `docs/furniture-library/bedroom-board-brief.md` و`kitchen-board-brief.md`، والصور في `assets/images/bedroom-board/` و`kitchen-board/` في الريبو الرئيسي. المولّد بيبني `furniture/beds/NQ-BED-00x/` و`storage/NQ-STO-00x/` و`kitchen/NQ-KIT-00x/`، والمكتبة بقت 40 قطعة. خامات جديدة في الكتالوج: steel وglass وenamel. STO‑001 وKIT‑001 و002 مجرد صناديق، فالـ LOD1 بتاعهم هو نفس الـ LOD0. كارت السرير فيه `mattress` (عرض وطول المرتبة).
  - **السراير:** التصميم بيتحدد بعرض مرتبة الريفت: من 1.75 م وأكتر → NQ‑BED‑001 (`?bed=NQ-BED-002` للإطار البلوط)، ومن 1.45 لـ 1.75 → 003، ومن 0.8 لـ 1.45 → 004. مرتبة الريفت بتنطبق على مرتبة الموديل والإطار بيطلع برّاها زي الرسمة. الإطار كله بياخد عرض السرير القديم (W + 16 سم)، وبعد ما كل الموديلات تتحمّل `fitBedsToStands` بيضيّق السرير لحد 0.8 لو الكومودينو أقرب (في الريفت الكومودينو ساعات بيبقى لازق في الإطار، والسرير كان بيدخل فيه، والمستخدم اشتكى من ده 2026‑12‑04). `bedClash` في الـ audit لازم تفضل فاضية. الطول بيمشي على طول الريفت (من 0.8 لـ 1.2)، والضهر بيتمط من 0.8 لـ 1.15 بس. لو مش داخل في الحدود، بيرجع للسرير التجريبي القديم أو يفضل زي الريفت. `__walk.audit().furniturePilot.beds` بيعرض كل سرير ومقاسه ومكانه. **4006:** 5 كينج → 001. **4067:** 6 كينج → 001، و6 سنجل (0.92 م) → 004.
  - **الدواليب والتخزين (STO):** في المكتبة بس. الدواليب في الفلتين مبنية في الحيطة (mesh من غير ID)، فبتفضل زي الريفت زي ما اتفقنا.
  - **المطبخ:** مبني بالكود في `buildKitchen` وبنفس أطوال الريفت. الواجهات honey oak من غير مقابض: حزّ للصوابع في الوحدات السفلية، والعلوية بتتفتح بالضغط. الأسطح ترافرتين على الحيطة وكلكتا على الجزيرة الحقيقية بس (طولها 1.2 م أو أكتر ومفيش حيطة وراها)، والجزيرة جوانبها بلوط محزز. البوتاجاز مينا أوف وايت: 5 مقابض نحاس، وفوقه 4 شعلات وشبكة زهر، وفرن زجاج أسود ومقبض نحاس. الشفاط محارة أوف وايت مسلوب، وتحته خلفية ترافرتين من السطح للشفاط. التلاجة بتفضل ستانلس. `?kitchen=classic` بيرجّع المطبخ اللاكيه الأبيض القديم.
  - أي run الريفت شايفه جزيرة وجنبه حيطة (زي الوحدة الـ 60 سم اللي جنب البوتاجاز في 4067) واجهته بتتلف ناحية الأوضة، ولو الوحدة مربعة بتتلف 90°. الأول كانت الضلفة ناحية الحيطة، وده ما كانش باين في اللاكيه الأبيض.
  - **4006:** المطبخ فيها mesh من الريفت مش casework، فما اتغيرش. **4067:** 6 runs، وبوتاجاز وحوض وتلاجة.
- **مراجعة الـ 40 موديل وخامات الرندر** (2026‑12‑04، طلب المستخدم: "صلح الكل حتى لو مش مستخدم / وكمان استخدم نفس ماتريال الرندر"):
  - **الخامات:** ألوان اللوحات sRGB، والعارض كان بيقراها linear فكل القماش والحجر كان بيطلع أبيض تقريبًا (حتى السراير في الفلل). `libMaterials` دلوقتي بيحوّلها linear، وبيغمّق القماش والحجر والـ lacquer شوية (`LIB_DEPTH`) لأن البيت متنوّر بالإضاءة والسما مع بعض. الجلد بقى نفس جلد الكونياك بتاع ترابيزة السفرة (التكستشر هو اللون، فاللون أبيض). الخشب فضل `woodMaterial(true)`، يعني نفس الـ honey oak بتاع البيت كله (`woodFinishes.bad` لازم تفضل فاضية؛ جربت خشب أغمق للكتالوج بس، والـ audit رفضه، وده صح).
  - قماش الكتالوج بقى نوعه `libFabric`/`libBoucle`، علشان أنظمة التشطيب (classic/warm/calm) ما تلوّنهوش بلون الباليتة (كانت بتلوّن `fabric` بس بعد ما تغيّر التشطيب).
  - **صفحة المعاينة** `furniture/preview.html` بتقص كود الخامات من `showcase.js` نفسه (rng، veins/marble، grain، rmat، `LIB_DEPTH`/`libMaterials`، envFrom) وبتستخدم نفس الإضاءة والـ exposure بتاع العارض، يعني اللي بتشوفه هو نفس الرندر. لو غيرت أسماء الدوال دي، عدّل الـ `cut(...)` في الصفحة.
  - **المولّد:** `sweep` بقى فيه `drop` (المساند بتنزل لقدام) و`round_end` (طرف مدوّر بدل القطع المستقيم)، و`Model.tube` (إطار منحوت على مسار)، و`bez`، و`loft` (قواعد بتوسع لفوق). اتعمل من جديد: SOF‑002 (مساند ملفوفة)، SOF‑005، SOF‑006 (مساند مايلة)، SOF‑007 (قنوات بتلف مع الضهر للمساند)، CHR‑001/003/004/007 (ضهر بيلف ومساند نازلة)، CHR‑002 (إطار من خط واحد)، CHR‑005 (المسند بيكمل للرجل)، CHR‑008 (ضهر واحد بقنوات)، TBL‑003 (فلوت حوالين القاعدة كلها)، TBL‑005 (قواعد واسعة من فوق)، TBL‑006 (فلوت أنعم)، STO‑003 (زوايا أنضف)، KIT‑007 (جوانب الحوض لحد الرخامة، كان بيبان من الجنب)، والمفارش في كل السراير بقت قطعة واحدة نازلة على الجناب.
  - الخشب في اللوحات walnut أحيانًا، بس القاعدة إن الخشب honey oak دايمًا.
  - جولة تانية بعد كده: CHR‑005 بقى المسند فيه خط واحد بيلف من الرجل القدامية حوالين الضهر للرجل التانية. SOF‑001 اتشالت منه المخدات البيضا (مش في اللوحة) وبقت مخدات الضهر أعلى. SOF‑005 مخدات الضهر بقت كبيرة ورا القعدة. SOF‑007 رؤوس القنوات بقت أنعم. CHR‑008 بقى ضهر واحد بقنوات. TBL‑003 السطح بقى طالع 10 سم عن القاعدة. السراير كلها بقت لحاف أبيض وفوقه بطانية بلون البيج من عند الرجلين (`bedding`: `duvet='linen'`، `throw='cushion'`، والسنجل `throw='accent'`)، زي الأربع لوحات.
  - **الـ honey oak بتاع البيت كله اتغمّق** (المستخدم وافق 2026‑12‑04): `HONEY_OAK.color` من `#A67246` لـ `#5C2C10`، علشان التكستشر فاتح والبيت متنوّر مرتين، فالخشب كان بيطلع باهت. دلوقتي لونه زي اللوحات. ده بيغيّر كل خشب البيت (أبواب وفرش الريفت والكتالوج) بنفس اللون، وفحص `woodFinishes` لسه شايف لون واحد. لو حد عايز يرجّعه: سطر واحد في `showcase.js` وسطر في `check-showcase-furniture.mjs`.
- **الكتابة ثلاثية الأبعاد في الريفت (Model Text)**: 4006 فيها "HIDDEN DOOR" (id 2670109) عند باب المجلس. `showcase_export_mesh.py` بيتخطى `DB.ModelText` من دلوقتي، والعارض بيخبّي الكتابة في البيانات القديمة (قطعة واطية ≤ 35 سم، رفيعة ≤ 30 سم، 150+ مثلث للمتر، جوه نفس الـ mesh). الاختفاء يبان في الفلل المتصدرة قبل كده من غير إعادة تصدير.
  - القطعة المودرن بتتبني في نفس المكان من خريطة ارتفاعاتها، وبنفس أدوات البناء بتاعة فرش الريفت.
  - **بتفضل زي الريفت:** أي قطعة لازقة في حاجة أعلى من 1.6 م، أو ترابيزة على ارتفاع مكتب، أو قطعة مش واضحة.
  - أوض النوم اللي عليها كتابة بس بتتعرف حدودها من الحيطان (`planZones`)، وده علشان نعرف مكانها بس.
  - **4006:** الديڤان الخشب عند رجل السرير بقى قعدة منجّدة في نفس المكان، ومعاه قطعتين تانيين.
  - **للفحص:** `__walk.idless()`.
- **⚠️ الفرش من حيطان الأوضة مقفول افتراضيًا** (2026‑11‑30):
  - المستخدم رفضه لأنه بيتجاهل توزيع الفرش اللي المهندس راسمه في المسقط.
  - قصد المستخدم: **مكان ومقاس كل قطعة من المسقط 2D، والشكل مودرن من تخيلنا**، ولو الشكل مش واضح نرجع للـ 3D.
  - الكود موجود للدراسة بس مع `?plan=on`، وفيه: استخراج الفراغ، وقراءة الحيطان والشبابيك، والتأكد إن الحيطة لازقة في ضهر السرير، وتقسيم الكنب المتصدّر من غير ID.
  - التفاصيل اللي تحت دي بتوصف الوضع ده.
- **فرش من المخطط** (`planFurnish` في `showcase.js`، اتعمل 2026‑11‑30 بطلب المستخدم):
  - أسامي عائلات الريفت وأشكالها مش مضمونة (4006: عائلة اسمها "6 Seats" فيها 12 كرسي، وكنب متصدّر من غير ID).
  - أوض النوم والمجالس اللي ليها حدود غرفة في الريفت بتتفرش من المخطط: الحيطان والأبواب والشبابيك (الإزاز لحد الأرض شباك، مش باب) والدواليب الثابتة.
  - السرير على حيطة مصمتة لازقة في حرف الأوضة، ومتأكد منها بأشعة على الموديل نفسه (`planHeadFlush`). جنبه كومودينو لو الحيطة تكفي، وإلا بيصغر مقاس واحد. 70 سم فاضية عند الرجلين، وبعيد عن الأبواب.
  - المجلس: جلسة أرضية على كل حيطة طولها 1.2 م أو أكتر، وكل ضلع بيتبني لوحده (الركنة للضلع الأطول)، وسجادة واحدة وترابيزة أو اتنين في النص.
  - فرش الريفت اللي في الأوضة بيستخبى. الأعلى من 1.6 م (دواليب، رفوف) بيفضل ويتساب حواليه فاضي. الفرش المتصدّر من غير ID متقسّم مثلثات، وبيتشال اللي منه تحت 1.6 م ومش تحت سقف دولاب، وبيرجع في وضع «كما في الموديل».
  - **أي أوضة المخطط فيها مش كفاية** (مساحة مفتوحة عليها كتابة بس، أو مفيش حيطة آمنة للسرير) بتفضل بفرش الريفت المحسّن زي الأول. `__walk.planSkipped()` بيقول السبب.
  - للمقارنة: `?plan=off`. للفحص: `__walk.plan()`، و`planRooms` في `__walk.audit()` (كل قطعة جوه الأوضة، ومش قدام باب، والسرير لازق في الحيطة ومتجه صح).
  - **المساحات المفتوحة اللي عليها كتابة بس** (`planZones`):
    - العارض بيطلّع الفراغ بنفسه على شبكة 10 سم: الأرضية جوه البلاطات، والحيطان والإزاز والأبواب المقفولة بتفصل، والغرف اللي ليها حدود متشالة.
    - كل كتابة بتكبر في الأرضية حواليها بنفس السرعة، فالمساحة المفتوحة بتتقسم بين الكتابات اللي فيها. أي مساحة بتطلع لبرّه البيت بتتساب.
    - **معيشة** (`planLiving`): كنبة قدام حيطة تلفزيون (حيطة مصمتة 1.8 م على الأقل)، على بعد 2.3 لـ 3.1 م منها، وترابيزة قهوة وسجادة.
    - **سفرة** (`planDining`): بتتعمل بس لو مفيش ترابيزة سفرة في الريفت، ولو موجودة بتفضل زي ما هي. الترابيزة على قد المساحة، ومعاها كراسي كل 62 سم.
    - **فتحة واسعة** (أكتر من 1.6 م) بتتحسب ممر 50 سم، مش باب محتاج متر.
  - **`__walk.planSkippedF()` و`__walk.rugs()`:** للفحص في وضع debug.
- **كراسي السفرة:** لو كراسي الترابيزة متصدّرة من الريفت كعناصر لوحدها، العدد والأماكن بتتاخد منها وبيتحط مكانها الكرسي المودرن المنجّد. مقاس الترابيزة بيتاخد من الموديل مش من الاسم.

## 2.6 لسه مفتوح

- **فرش من المخطط لسه ناقصه:**
  - المطبخ والمداخل.
  - المعيشة الضيقة (عرضها أقل من 3 م) أو اللي حيطانها كلها إزاز.
  - الأوض اللي ما لقيتش فيها حيطة آمنة.
  - كل دول بيفضلوا بفرش الريفت المحسّن.

- **الكحلي في أوضة النوم:** اتشال (2026‑12‑06): كل أوض النوم بقت بلون توب واحد هادي.
- **قاعدة الشباك البارز:** المنطقة اللي برّه تحت الشباك البارز جنب السلم بقت كريما زي السلم، لأن خامة حجر الريفت هناك جوه نطاق السلم. ممكن تحتاج مراجعة.
- **باكدجات المهندسين:** عمر ومروة عندهم نسخة الأداة القديمة، فبترفع الموديل من غير ضغط. شغالة عادي، ولو اتعمل لهم zip جديد بيتلغي مفتاحهم القديم.
- **الرابط القصير (P1‑4):** اتلغى، لأن المستخدم ما عندوش دومين.

## 3. شغل يومي (المستخدم ممكن يطلبه)

| المطلوب | إزاي |
|---|---|
| مهندس جديد | `node tools/revit/pack-showcase-extension.mjs --engineer "NAME"`، وبعدها شغّل محتوى `dist/engineers/NAME.sql` في SQL Editor بتاع مشروع NITAQ_SHOWCASE، واتأكد إن المفتاح شغّال (op `links` يرجّع 200)، وسلّم الـ zip للمستخدم. |
| إيقاف مهندس | في SQL Editor: `update public.showcase_publishers set active = false where name = 'NAME';` |
| رابط تاني لفيلا (لمالك تاني مثلًا) | من SQL Editor: `insert into public.showcase_links (token, villa_slug, label) values ('villa-XXXX-<12 حرف عشوائي من a-z و2-9>', 'villa-XXXX', 'owner');` والرابط بيبقى `https://nitaqengineering.github.io/ALL_SYSTMS_NITAQ/showcase/?v=<token>` |
| قفل رابط | `update public.showcase_links set active = false where token = '...';` |
| عدد مرات فتح الروابط | `select villa_slug, label, opens, last_opened_at, active from public.showcase_links;` |
| رفع فيلا من الجهاز يدويًا | `node tools/revit/showcase_publish.mjs upload <slug> public/showcase/data "Title"` (بيستخدم `%APPDATA%\NITAQ\showcase.json`) |
| إعادة تجهيز فولدر التثبيت العام | `node tools/revit/pack-showcase-extension.mjs` (بيطلع في `dist/NITAQ-Showcase`) |
| قبل أي commit | `node scripts/update-manifest.mjs` وبعده `npm run check` (لازم كله PASS) |

ملاحظات:
- أوامر الأدمن في `showcase_publish.mjs` (`publisher add`، `link`، `links`…) محتاجة `SHOWCASE_SERVICE_KEY` في `.env`، وده **مش موجود**. استخدم طريقة SQL Editor اللي فوق.
- الـ SQL Editor بيطلب تأكيد «Potential issue detected» قبل أي `delete`. ده طبيعي.

## 4. قواعد لازم تتمشي عليها (المستخدم طلبها)

1. **بيانات الفلل ما تتعملهاش commit أبدًا** (`public/showcase/data/*`، ما عدا `sample-villa.js`).
   - الريبو عام، و GitHub Pages بينشر كل اللي في `public/`.
   - حصل قبل كده إن فيلا 4067 اتسرّبت مرة.
2. **ما ترفعش على GitHub ولا تدمج في `main` غير بموافقة صريحة من المستخدم.** ودايمًا افحص الرفع إن مفيهوش مفاتيح ولا بيانات فلل.
3. **تشغيل الريفت قراءة فقط.** ما تعدّلش موديل المستخدم.
   - تعديل في العارض بس مش محتاج تصدير جديد من الريفت.
4. **الأسرار:**
   - ما تكتبش ولا تنسخ مفتاح `service_role` أو `sb_secret`، ولا تعرض مفتاح مهندس (`nsk_…`) في الشات.
   - المستخدم هو اللي يحط الأسرار بنفسه في `.env`.
   - ممنوع تسجيل دخول أو خروج، ومتكتبش باسوورد.
   - ممنوع تضغط على Upgrade أو أي حاجة فيها دفع.
5. **ستايل العارض** (المستخدم اختاره وبيرفض غيره):
   - **الأولوية:** واقعية ونعومة في الحركة. قيس زمن الفريم في وضع التجوّل قبل ما تضيف أي حاجة تقيلة.
   - **التشطيبات:** حيطان أوف‑وايت وأسقف بيضا. الأبواب والخشب بلوط عسلي `#8C5C30` (اختيار المستخدم، 2026‑12‑06، كان لاكيه أبيض قبل كده). ممنوع كرانيش وبراويز، وممنوع خشب مرسوم بيبان مزيّف.
   - **الفرش:** ألوان دافية ليها روح (جوز Walnut، كالاكاتا، نحاس، قماش أوتميل). وأي قطعة بديلة لازم تحترم المسافات، زي الكومودينو بعيد 15 سم عن السرير.
   - المستخدم بيبعت صور مرجعية، ونفّذ عليها بالظبط.

## 4.5 الفحص الذاتي (إجباري بعد أي تعديل في العارض)

افتح `http://localhost:4176/showcase/?v=<رابط الفيلا>&debug` (أو `?p=<slug>&debug`)، ادخل التجوّل، وشغّل في الـ Console:
`__walk.audit()`. لازم النتيجة تبقى `ok: true`. الفحص بيراجع على الفيلا اللي فاتحها كل غلطة لقيناها قبل كده:

| البند | بيقيس إيه | الغلطة اللي حصلت |
|---|---|---|
| `tiles` | كل حيطة عليها سيراميك لازم تكون في حمام أو مطبخ، أو قدام حوض في نفس أوضته | سيراميك ظهر على حيطة المجلس من ورا الحمام |
| `sanitary` | كل حمام أو تواليت فيه مغسلة لازم يكون فيه مرحاض، وعدد المغاسل على قد المساحة | المرحاض اتقرا مغسلة، فطلعت مغسلتين في تواليت الصالة |
| `walking` | كل أرضية مفتوحة لازم تقبل خطوة | السلم كان بيقفل عند فتحة 4 سم في الموديل |
| `chairs` | كراسي طقم السفرة لازم تبقى بنفس العدد المكتوب في اسم العائلة، ووشها للترابيزة. والكرسي اللي لوحده لازم يبص في نفس اتجاه الريفت | ترابيزة 8 كراسي طلعت 4، واتنين من كراسي البار كانوا معكوسين |
| `stairs` | لو فيه خامة سلم في الريفت، لازم يكون اتعمل لها رخام ودرابزين | — |

ولو الموديل ما اتحملش، السبب بيتكتب في الـ Console (`showcase model: ...`)، مش بيختفي.

## 5. أفكار لسه ما اتعملتش (ما تبدأش فيها غير لو المستخدم طلب)

- بوابة أدمن صغيرة (صفحة) لإدارة المهندسين والروابط بدل SQL Editor.
- مشروع Supabase المجاني بيقف لو فضل 7 أيام من غير استخدام. لو حصل، يتعمله Restore من الداشبورد.
- العارض ما بيستخدمش صور الخامات اللي جاية من الريفت (`<slug>.tex/`)، ومش بتترفع للسحابة.

## 6. لو المساعد الجديد على نفس الجهاز

- **Claude Code** (حتى لو بحساب تاني على نفس مستخدم الويندوز) بيقرا تلقائي:
  - تعليمات المستخدم في `C:\Users\younes\.claude\CLAUDE.md`.
  - الذاكرة في `C:\Users\younes\.claude\projects\C--Users-younes-Documents-Codex-2026-11-05-new-chat-2-NITAQ-GITHUB-READY\memory\`، وفيها `showcase-3d-viewer.md`.
- **ChatGPT/Codex** ما بيشوفش الحاجات دي. اديله الملف ده، و `AGENTS.md` في جذر المشروع بيشاور عليه.
- **تعليمات المستخدم الثابتة** (من `CLAUDE.md`، عشان Codex يعرفها):
  - **الصور** اللي الشغل محتاجها بتتولّد من ChatGPT أو Gemini بحساب المستخدم، والبرومبت بالإنجليزي.
  - **ممنوع داخل الصورة:** أي كتابة، أو شعار نطاق (الشعار بيتحط بعدين من `public/NITAQ-Logo-gold.svg`).
  - **ألوان الهوية:** Navy `#101725`، Gold `#C9A25D`، أبيض، Steel `#6E7787`، Concrete `#EEEDEA`.
  - **حفظ الصورة:** بتتنقل من Downloads لـ `assets/images` باسم إنجليزي قصير.
  - **ممنوع:** تسجيل الدخول، والضغط على أي حاجة فيها دفع، ومسح محادثات المستخدم.

## مستوى صورة "زي الألعاب" (2026-12-04) — كله كود، صفر ملفات جديدة
- **شمس العصر:** الشمس على 40° بس من الأرض، جاية من قدّام البوابة الأعرض في سور الفيلا ومايلة 62° على جنب (`aimSun`)، فالواجهة اللي الزائر داخل عليها منوّرة وظلالها طويلة، وبقع الشمس بتدخل جوه الأوض. لونها دافي (`0xFFE6C4`) وشدتها 2.5 في التجوّل.
- **تكيّف العين:** شعاع لفوق ضد الأسقف 4 مرات في الثانية (`dayLight`). تحت السما المكشوفة: exposure ‏0.5. تحت سقف: 0.72. التحويل بياخد حوالي ثانية زي الألعاب، ونور الشباك (`keyLight`) والضباب بيمشوا معاه.
- **السما:** أزرق أغمق، وقرص شمس بتوهّج (`sunGlow`، sprite). الانعكاسات ونور السما جايين من نفس صورة السما (PMREM من البانوراما). القبة والشمس بيمشوا مع الكاميرا (`skyFollow`)، وده صلّح بقعة سودا كانت بتظهر في السما في المواقع الكبيرة زي 4006 (القبة كانت أبعد من الـ far plane).
- **الأرض برا:** حجر ورمل بيترسموا بالكود (`groundTexture`، canvas)، وممتدة 90 م في الضباب. المشي لسه واقف عند `outsideLimits` (18 م).
- **الضباب:** `scene.fog` شغال في التجوّل بس. في المجسّم بيبقى بعيد جدًا فمش بيبان.
- **الألوان:** درجة ألوان زي السينما، الظل مايل للبارد والنور مايل للدافي مع منحنى فيلمي (`GRADE`)، وبعد FXAA فيه sharpen خفيف وdither ضد الـ banding (`FINISH`). الـ bloom شغال بالنهار كمان على الحاجات اللي منوّرة جدًا بس، وبيتقفل بالنهار على الأجهزة الضعيفة (لما الـ AO يتقفل).
- **حيطة بلونين جوه الأوضة (اتصلحت 2026-12-04):** الدهان واحد (`#e8e0d2`)، بس الحيطة اللي الشمس جاية عليها من الشباك كانت بتنوّر أكتر بكتير من اللي جنبها، فالعين بتشوفهم لونين. الحل: الشمس تحت سقف بقت 1.1 بدل 2.5 (في `dayLight`، وبرا لسه 2.5)، و`fillLight` دافي من الناحية التانية بـ 0.85 من نور الشباك، ونور السما (`hemi`) محايد جوه وأزرق برا بس. اتجرّب كمان إن كل الحيطان تعمل ظل من الوشين (`shadowSide = DoubleSide`) وما فرقش، فاتشال.
- **قاعدة جلسة المجلس (اتصلحت 2026-12-04):** في جلسة L أو U جاية من Revit قطعة واحدة، القاعدة الخشب كانت بتتقطع على شبكة لوحدها (1.2×0.6) غير شبكة المراتب (0.95×0.75)، فكان فيه حتة قاعدة من غير مرتبة طالعة لقدّام زي درجة خشب. دلوقتي القاعدة بتمشي تحت كل مرتبة وراجعة لحد الحيطة تحت مساند الضهر (`seatMajlis`).

## WC and vanity to studied dimensions (2026-12-04)

User feedback: the WC did not look real, the vanity was too wide, and the dimensions needed study.

- **WC**: a rimless wall-hung pan, 36 cm wide and about 55 cm out from the wall. The seat is at 42 cm and the bowl is clear of the floor. The profile is a lathe (`WC_PAN`) scaled to an oval. The cistern is concealed: only a low china back and the brass flush plate at 1 m show. No tank-like box.
- **Vanity**:
  - Width is the basin plus 10 cm each side, clamped to 60–90 cm. It never goes into a side wall (`reach`, with the top's 1 cm overhang allowed for).
  - Its edge keeps 40 cm clear of any WC's centre line on the same wall.
  - Where the walls are tight, it slides off the basin's centre towards the open side; the bowl stays inside the top.
  - Depth is 47 cm, or 40 cm where less than about 1.1 m is free in front.
  - The mirror follows the vanity's width and offset.
- **How it is built**: `replaceSanitary` runs over the pieces twice. The first pass only records where the WCs stand (`wcSpots`), so each vanity is sized knowing the WC beside it. Side effects are guarded with `scanning`.
- **Debug**: `__walk.vanities()` gives each vanity's width, offset, depth and side limits; `__walk.sanitary()` gives the classified pieces.

## TV wall, wudu basin, label-only kitchens (2026-12-04)

User feedback: no panel behind the TV; a broken basin in 4006's ground-floor bathroom; 4006's kitchen untidy; review the whole project.

- **TV** (`buildTV`):
  - With a wall behind the unit, the TV hangs flat on the plain wall, centred at 1.3 m. The travertine feature panel is gone.
  - The console runs 30 cm past the TV on each side.
  - With no wall behind, nothing changes: the TV stands on the console.
- **Wudu basin** (`replaceSanitary`, kind `wudu`):
  - What looked like a broken basin in 4006 is a 1.0 × 0.46 m china tray in Revit, 2–10 cm off the floor, with a tap at about 35 cm. That is a wudu foot basin.
  - It used to fail the size filter and stayed raw Revit.
  - It is now a Calacatta kerb 18 cm high around a china tray, with a brass drain. Revit's size and place are kept, and the tap stays.
- **Kitchens that Revit only labels** (`labelKitchens`, villa 4006):
  - The kitchen had a "Kitchen" text label but no room outline, so nothing was rebuilt.
  - The mesh loop now builds walls, floors and doors first. Then the label grows over the free floor between the walls (`planZones` with a kitchen type), and the largest rectangle it claims becomes a kitchen room in `L._labelRooms`.
  - The furniture split, `buildKitchen`, the wall tile mask, `roomAt` and `roomTypeAt` read it through `allRooms(L)`.
  - It stays out of `L.rooms`: the panel's room list, outlines and labels need Revit rooms (area, outline mesh), and a missing area there had aborted loading.
  - Result in 4006: 4 cabinet runs, the sink in its counter, the range and the fridge in place, and tiled walls.
- **Debug**: `__walk.sanitarySkip()` lists the china pieces left as Revit, with their box (`[width, bottom, top, depth]` above the floor); `__walk.kitchenFromLabel()` lists the label kitchens.

## Game-style walking, controls and map (2026-12-04)

User request: move towards a game feel in movement, look, controls and the map, and more realism, without growing the files (no new assets; everything is code).

- **Movement** (`stepWalk`):
  - Hitting a wall at an angle slides along it (the wall normal comes from `blockedAt` into `hitN`) instead of stopping dead; head-on still stops.
  - C toggles crouch: eye at 1.1 m, half pace.
  - Running (Shift) widens the lens about 12%.
  - Side-stepping leans the head slightly.
  - Standing still keeps a faint breathing motion when head motion is on.
- **Footsteps**: synthesised with WebAudio, so there are no sound files. One per step: brighter with a heel knock on indoor stone, duller outside, softer when crouching. They can be switched off in the walk settings ("أصوات الخطوات").
- **Keys**:
  - Read by position (`e.code`), so WASD works on an Arabic layout.
  - M opens or closes the full map.
  - Double-click locks the mouse for game-style look; Esc first frees the mouse, and a second Esc leaves walk mode.
- **Map**:
  - The minimap is round, centred on the walker, about 7 m across in each direction, and turns with the view; ahead is always up and the ش/N mark shows north.
  - Tapping it (or M) opens the whole floor north-up in the middle of the screen, with room and label names. Tapping there jumps to that spot facing the open side of the room (`openView`).
  - The plan image is rendered at a fixed `PLAN_PX` (1024) whatever the canvas size.
- **Lens realism** (`FINISH` pass, walk only; `live` uniform is 0 for photo export): a trace of colour fringing towards the frame edges and a fine moving film grain.
- **Debug**: `__walk.me(yaw?)` returns, and can set, the walker's position and heading.
- **Known, by design**: glass in the architecture does not block walking (sliding doors are often modelled as glass), so the walker can pass through a window.

## Gallery lighting: wall washers, warm night, limewash (2026-12-04)

User request: get closer to a reference video (a gallery-like villa at night with arcs of light on the walls), in the browser and without growing the files.

- **Wall washers** (`buildWashers(segs)`, called from `buildCeilings`):
  - Along every solid wall under a ceiling, a downlight sits 35 cm off the wall about every 1.3 m.
  - "Solid" means a raycast hits the wall face at 0.5, 1.3 and 2.0 m high and at -0.4, 0 and +0.4 m along it, so doors, windows and openings get none.
  - Each throws a computed arc (`washTexture()`: cone 16°–40°, inverse-square, fading towards the floor) that reaches the floor softly. No image files.
  - All arcs are one merged additive mesh (`washMesh`, one draw call). Grid downlights within 70 cm of a washer are removed, and the washers join `spots` (`wash: true`), so the night light pool can pick them.
  - Opacity is 0.16 by day (barely there) and 0.95 at night; hidden with the flat ceiling scheme.
  - Counts: 130 in 4067, 85 in 4006. `__walk.washers()` returns the count.
- **Warm night (walk mode)**: the hemisphere light is warm (`0x9A8670`, 0.13) instead of blue, exposure 1.12, and the pool lights are 1.6 within 8 m.
- **Limewash walls** (`plaster()`): soft cloudy mottling (46 faint blobs, alpha 0.007–0.018), crossed brush arcs and fine stipple, drawn wrapped so the texture tiles without seams. A first try with stronger blobs looked like smoke stains and was toned down.

## Free-standing console = coffee table; map walls (2026-12-04)

- **Coffee table**: in villa 4006 upper living, Revit has an id-less slab on two supports, 1.24 x 0.40 m at 80 cm, standing in the middle of the seating. `caseKind` read it as a console, so it stood as tall as a counter between the sofas. Now a console with no wall behind it in a living room or majlis is built as a coffee table at 42 cm, keeping its Revit footprint and place. `__walk.idless()` logs it as `table (free console)`.
- **Map walls** (`wallCut`, called by `renderPlan`): Revit walls come as open shells with no bottom faces, so the top-down plan render showed no walls (the poché cap is also hidden while walking). The side faces of the `wall` and `ext` groups are cut at plan height into segments. The band between each segment and its facing parallel segment, 4-45 cm away, is filled navy `#101725`, and every face keeps a thin line. Doors and windows stay open. This feeds both the minimap and the full map (M).

## Curtains back, floor to ceiling, half open (2026-12-05)

User request: studied curtains on the windows, inside the villa only, in the main rooms; none in baths, kitchens or main entrances. Floor to ceiling, partly open, never covering the whole window.

- `buildCurtains()` existed but was no longer called (removed in 660b34e), and its glass filter was inverted (it kept only mirrors). It is now rebuilt and called after `buildChandeliers()`. Meshes go in their own `curtainGroup`, not `realGroup`, so the furniture audits don't see them.
- **Which windows**:
  - Window glass, not mirrors; at least 80 cm wide and 1.5 m tall, starting within 1.2 m of the floor.
  - Exactly one side must be a main room (`living` / `majlis` / `dining` / `bedroom`, so office and family count). That side needs a ceiling over it and a floor within 35 cm of the level (no double-height void).
  - Glass with a main room on both sides is an interior screen and gets none.
  - Baths (`wet`), kitchens, service rooms and unlabelled halls or entrances are not main rooms, so they get none.
- **The drape**:
  - Two pleated warm-linen panels (`0xD9CEBD`), each about 27% of the window width (0.45–1.6 m), stacked at each side. About 12 cm of each stack sits on the wall past the glass; the middle stays open.
  - They hang 15 cm in front of the glass, from the finished ceiling (raycast) to the floor, under a slim white ceiling track 20 cm longer than the window on each side.
- **Counts**: 21 windows in 4067, 18 in 4006. `__walk.curtains()` logs every window, with a reason for each skip.

### Curtains, second pass (2026-12-05)

User: some rooms and some hall glass had none; make them a little see-through, in a colour away from the walls.

- **Fabric**: sheer ivory voile `0xFBF9F4`, opacity 0.72, no shadow casting, `depthWrite` off, `renderOrder` 3. It reads brighter than the beige limewash and lets the daylight through.
- **Main room** (`curtainRoom`): a Revit room of a main type first. Otherwise the nearest text label, which now understands dining, hall/صالة, reception/استقبال, guest/ضيوف and office. Labels for outdoor areas and entrances (`CUR_OUT`: outdoor, terrace, balcony, garden, roof, entrance, تراس، مدخل…) never count, so "Outdoor Sitting Area" is no longer a room.
- **Indoor side**: a main room 0.6 or 1.2 m in, with something overhead (ceiling, slab or roof: `covered`). The floor check only rejects a void below; a bed or sofa top no longer counts as "no floor".
- **Both sides read as main rooms** (a covered terrace beside a label): the side that is more inside wins. Score: Revit room +2, ceiling +1, walls round and ahead +1. A tie is skipped.
- **Not windows**:
  - Glass that belongs to furniture (`meshGroups.furn` / `realGroup`), e.g. glass-fronted wardrobes. These were the "windows" behind shelving in 4006.
  - Glass whose far side is any Revit room (a dressing room or bath), or roofed and walled: interior screens.
- **Sizes**: at least 60 cm wide and 1 m tall, starting up to 1.6 m above the floor. High-sill bedroom windows (1.2–1.55 m) now get their floor-to-ceiling drape.
- **Counts**: 4006: 20, 4067: 22.
- **Debug**: `__walk.curtains()` (each skip has a reason; `why` holds per-side tests), `__walk.roomInfo(px, py, levelId)`, `__walk.curtainProbe(px, py, levelId, ax, ay)`.

## Door frames square to the wall; skirting on exterior walls' inside faces (2026-12-05)

- Door frames were skewed about 3.5° (hinge-to-leaf-centre is off the wall line by half a leaf
  thickness), so one jamb and casing sank into the wall and the other floated. `dressDoors()` now
  takes the wall direction from the leaf's principal horizontal axis (PCA of its vertices).
- Openings wider than 3.2 m (a vehicle gate in 4067's boundary wall) get no casing: it spanned
  the garden.
- `buildSkirting()` also walks the `ext` group (inside faces of exterior walls had none). An ext
  face only gets a skirting when it stands on a floor and has a ceiling or a floor over it within
  6 m at 0.3 m out (2 of 3 samples), so facades stay bare. Runs: 4006 105 → 177; 4067 301.
- Second pass (user: skirting still stopped short of wall ends): faces shorter than 25 cm (wall
  returns beside doors, corner pieces) were skipped. Now any face of 4 cm or more counts (under
  36 cm it is tested once in the middle), and each run is 2.4 cm longer so outside corners close.
  Runs: 4006 177 → 466; 4067 301 → 904; audit clean.

## Curtains never outside (2026-12-05)

- 4006's entrance has an outer glass screen 1.7 m in front of the double-height windows. The porch
  between them is covered by the roof overhang (a `ceil` soffit), stands on an `arch` slab and lies
  within 7 m of the "Living" label, so it read as a room and got 8 m curtains on the outside.
- `buildCurtains()` now skips a window when more window glass stands within 2.2 m behind it on the
  room side (an outer layer, logged 'outer glass layer'), and a room side whose ground is `pave`.
  4006: 20 → 19 windows; 4067: 23.

## One finish (warm modern) and one ceiling (floating modern) (2026-12-05)

User: four styles were too many and none looked real; keep warm modern, push it, and design one
considered modern ceiling that suits every villa.
- `SCHEMES` holds only `warm`; the finish and ceiling pickers are hidden (`#fins`, `#ceils`), the
  descriptions stay. Defaults: `finish: 'warm'`, `ceil: 'cove'`, `doorWood: 'oak'` (the door picker
  stays). Walls #F3F1EC warm white limewash (was #EDE7DD, which read dark beige in shade, changed 2026-12-17; before that #E2D9CB, lightened 2026-12-05 with a 0.4 mm plaster relief, `triBump`), ceilings #FAF7F2, floor marble tint #ECE7DF honed to 0.27.
- Furniture palette `warm`: real wood (no white lacquer), brushed champagne brass #B08D57 instead
  of matte black (pendants read as brass now), rug #8A7560.
- Skirting (`skirtMat`) takes the wall colour 4% darker, satin.
- Ceiling: main rooms (curtainRoom: living, majlis, dining, bedrooms; not on paving) get the 60 cm
  band dropped 22 cm with the hidden LED slot and downlights in the band; the 1.5 m grid is removed
  from their field (within 4.5 m of a band, on its room side), dropped Revit ceilings keep theirs.
  Other rooms: flat with the grid.
- The band is found by cutting every `wall`/`ext` face at each level's ceiling height (faces often
  run past the ceiling to the parapet, and faces above window heads start high), merged into runs
  per line. Wall washers use the same cuts (all rooms, runs of 0.5 m or more).
- Curtains hang under the band (track 22 cm lower), like a pelmet. **Superseded below: the band is gone.**
- `buildWashers` never removes a dropped ceiling's own downlight (audit suspendedCeilings).

## GPT review fixes (2026-12-05)

A read-only review by GPT (Codex CLI) of the four commits above found three things, all checked and fixed:

- **Band downlights lit nothing at night.** They were drawn but never added to the night-light candidates.
  They now go into `bandLights`, and `nightLights()` draws from `spots` + `bandLights`.
  In the 4067 living room at night, 5 of the 8 pooled lights now sit on band downlights.
- **Band outside the villa.** In a 4006 first-floor bedroom, two band runs were on the outer face of the
  wall under an overhang. Each run now needs `enclosedAt()`: walls within 20 m to both sides and ahead,
  sampled 0.8 m in at 1.3 m height. 4006 went from 54 to 52 runs; the room's own band is unchanged.
- **Skirting on covered terraces.** The inside-face test (`indoor()`) also rejects a face whose ground
  0.3–0.9 m below the probe is paving. Skirting runs: 4006 went from 466 to 451 (outdoor seating, the
  entrance porch), 4067 from 904 to 902.

GPT also flagged that `buildCeilings()` raycasts every wall triangle, which could be slow on large
models. This was not changed: the cost is acceptable on both test villas. If a heavy model stalls,
batch the faces first or add a BVH.

## Presentation tools, versions and client notes (2026-12-05)

GPT (Codex CLI, read-only) suggested 10 improvements, and the user asked for all of them. They are
built and tested locally. **The cloud part is code only: the new migration and the two edge
functions are not deployed.** Deploying needs the user's explicit OK, and so does running the
migration on the showcase project.

**Viewer** (`showcase.js`, the "presentation tools" block near the end; `index.html`)
- **Tour** (`جولة` in the dock):
  - Stops are `D.tour` when the office set one in `<slug>.config.json` (`tour`).
  - Otherwise the tour builds itself: the outside first, then the main spaces of each level
    (Revit rooms and plan labels), ordered majlis, living, dining, kitchen, office, bedrooms.
  - Bedrooms: the master plus two more.
  - Each stop uses a Revit camera view standing in that room when there is one. Otherwise the
    walker is placed in the room facing its longest view.
  - Panel buttons: back, next, autoplay (9 s per stop), close.
  - Keys: PageUp/PageDown or n/p.
  - Stores, outdoor spaces, terraces and double heights are skipped (`TOUR_SKIP`).
- **Share the view:** the share button's link carries `at=`, the camera as a short string.
  - Walk mode: `w_level_x_z_floor_yaw_pitch`.
  - Orbit mode: `o_level_th_ph_r_tx_ty_tz`.
  - It also carries `night=1` and `lang=en` when they are on.
  - The link opens on that exact spot once the model is in (`viewState`, `applyView`).
- **Measure** (`قياس`): two taps on any visible surface draw a gold line with its length. When the
  line is sloped, the label also shows the level and height parts. Surfaces above the section cut,
  glass and sheer curtains are ignored.
- **Notes** (`ملاحظة`):
  - Tap a spot, write a note and an optional name. A numbered gold pin stays there.
  - The side panel lists the notes. Tapping one returns to the camera it was written from.
  - "إرسال الملاحظات لنطاق" sends the open notes to the office WhatsApp with a view link per note.
  - On a local file (`?p=`), notes stay in this browser (`localStorage`).
  - On an owner link (`?v=`), they go to the cloud, and the office's reply shows under the note.
- **Rooms list:** in walk mode, tapping a room walks into it. Lists respond to Enter.
- **Versions:** on an owner link with more than one kept version, a selector reopens the chosen
  version at the same camera. This gives a before/after view.
- **Robustness:**
  - The model download retries twice; if it still fails, a reload button shows.
  - A lost WebGL context shows a message with a reload button instead of freezing.
  - `prefers-reduced-motion` turns off the head bob and the opening turn.
  - `__walk.loadSeconds()` gives the load time (6–10 s locally for 4006 and 4067).
- Pins and the measurement live in their own layer, `#marks`. The `#labels` layer is hidden in
  walk mode and emptied by `renderUI`.

**Cloud** (migration `20261205000000_showcase_versions_notes.sql`, both functions)
- **`showcase_versions`:**
  - One row per upload.
  - Files of the last 10 versions stay in storage (`KEEP`); older files are deleted and the row
    gets `files_kept=false`.
  - Engineers' uploads no longer delete the previous files.
  - The admin `publish` path still writes one shared `data.json`, so it cannot keep old data.
    It still drops the old model.
- **`showcase_notes`:**
  - Written only through an active owner link: `POST ?v=` with `{op:'note'}`.
  - The id, text, point and view format are validated. At most 300 notes per villa.
  - Read with `GET ?v=…&notes=1`; the villa and the link label are not exposed.
  - The office side is `showcase-publish` with ops `versions`, `notes` and `reply`
    (`{id, reply, status: new|seen|done}`).
  - CLI: `node tools/revit/showcase_publish.mjs versions|notes <slug>` and
    `reply <slug> <id> <text|-> [done]`.
- The `showcase` function now allows POST (CORS) and returns `data.versions`. `?ver=n` opens a
  kept older version.

**Revit pipeline**
- **`tools/revit/showcase_check.mjs`** runs on the Revit button between build and upload.
  - Errors stop the upload: no levels, no model, an empty model, over 48 MB, over 3M triangles,
    or no names at all.
  - Warnings go to the engineer:
    - no Revit rooms;
    - no main space with a known name;
    - a level with a slab and no names (roof and basement excepted);
    - a room with zero area;
    - no camera views;
    - no furniture.
  - The button also asks "what changed in this version" (optional). It is stored with the version
    and shown next to the version number.
  - The engineer package (`pack-showcase-extension.mjs`) now includes the check. An older install
    without it skips the check.
- **Explicit room types:**
  - A room parameter `NITAQ Type` (or `NITAQ_Type`), else the room's Department, set to one of
    wet/bedroom/majlis/kitchen/dining/living/service/terrace/hall (or the Arabic word), wins over
    the name guess (`typeSource:'revit'`).
  - `<slug>.config.json` can also hold `roomTypes` (name → type) and `tour`.
- **Materials:** GPT suggested uploading the Revit texture images with the cloud publish. No work
  was needed: the viewer never uses those images. All materials are procedural in code, and the
  Revit colours travel in the data, so the online link looks the same as local.

**Not done** (needs measuring on a heavy model first): loading levels on demand, batching
`buildCeilings` raycasts, a BVH.

**Tests:** `scripts/check-showcase-present.mjs` (in `npm run check`) covers:
- every `$('id')` the viewer uses exists in `index.html`;
- the tools are wired in both languages;
- on a synthetic export: Revit types win, `roomTypes` and `tour` pass through the build, and the
  check stops empty, oversized and too-heavy villas.

`check-showcase-cloud.mjs` now also covers: versions kept and pruned to 10, `?ver`, notes written,
read and answered, and bad notes refused.

## Majlis TV, wardrobes, dressing ceilings, the minimal ceiling (2026-12-05)

User: cushions under the majlis TV; wardrobes lower than the doors (at least 2.80 m); a dropped
ceiling in the dressing rooms like the baths and kitchens; the band ceilings were ugly. They sent
photos of the look wanted: flat white ceiling, slim black linear tracks with lit segments, a
perimeter shadow gap with a warm glow on the top of the walls, minimal.

- **No seat under a TV** (`seatMajlis`, `tvAboveCell`): Revit merges a wall TV into one black mesh,
  so it is found by looking. From each mattress cell, at 1.3 and 1.7 m, towards each side within
  reach, a near-black (HSL l < 0.1, opaque) furniture/wall surface means a TV: that cell and the back
  cushions along it are dropped. 4006 majlis: the TV wall is clear, the side runs stay.
- **Dressing rooms** (`DRESS_RE`, `DRESS_H = 2.8`): `buildFalseCeilings` also takes rooms named
  dress / closet / wardrobe / ملابس, at fy + 2.80 (not originalY − 0.8). Label-only dressing rooms
  (4067 "F. Dress") come from `planZones` (`dressZones()`); a label whose space never closes
  ("M. Dress", open to the bedroom) gets a 1.8 m square around it for wardrobes only, no ceiling.
  The audit's suspended-ceiling check now compares against each ceiling's own `finishedY`.
- **Wardrobes** (`raiseWardrobes`, after `buildFalseCeilings`): in dressing rooms and bedrooms,
  upward furniture faces 1.5 m up or more inside the room are welded into pieces per mesh and
  height; a piece of 0.25 m² or more, deep (area/perimeter ≥ 0.12, so door leaves and headboards
  stay out) and against a wall is extruded up to the dressing ceiling (else 2.80 m, never into a
  ceiling) in the unit's own material (shared, so the finish, night and section cut follow), with
  a 12 mm dark reveal at the joint and door joints about every 55 cm. Group `raisedWardrobes`
  under `meshGroups.furn`; `__walk.wardrobes()` lists them (4006: 13, 4067: 14).
- **The ceiling** (`buildCeilings`, still `S.ceil = 'cove'`): the 60 cm band, lip, LED slot and band
  spots are gone, and so are `enclosedAt`, `nearBand`, `mainRoomAt`, `glowTexture` and the curtains'
  22 cm pelmet drop. Main rooms (living, majlis, dining, bedroom; Revit rooms, and label-only ones
  from `planZones`) are taken from their outline:
  - perimeter: along each outline edge, 12 cm in, wherever the plain ceiling is overhead and a wall
    or glass stands within 35 cm at ceiling height (an open side gets nothing): a 4 cm dark shadow gap
    (`trackMat`), a warm LED in it and a 75 cm wash down the wall (`washTexture`, additive);
  - linear tracks along the room's longest edge, one centred under 3.6 m wide, two at a quarter of the
    width (at least 80 cm in) from 3.6 m, 55 cm short of the end walls, kept 50 cm off walls and on
    one ceiling height: a black 3.5 cm track with 60 cm lit segments every 1.2 m. Each lit segment is
    a night-light candidate (`bandLights`).
  - the 1.5 m downlight grid stays out of any room that got tracks; the spot mesh is built after
    `buildWashers`. Double-height voids now show a clean flat ceiling.
- `check-showcase-present.mjs` guards all of this from coming back.
- **Night glare** (user, 2026-12-05: "the night lighting glows far too much"): the 8 pooled night
  lights were point lights 15 cm under the ceiling, and six of them landed on one room's track
  segments 1.2 m apart, so the white ceiling burnt out. The pool is now `SpotLight`s aimed straight
  down (60° half-angle, 81° for a chandelier), the picks are kept at least 2.2 m apart, a track
  segment gives 0.6 of a downlight, and the wall wash is 0.55 at night (was 0.9).

## Villa 116: curved walls, rugs, facades, no double click (2026-12-05)

- **No double click**: the game-style pointer lock (double click while walking) and its hint are
  gone; the mouse drags to look. The `pointerlockchange` handlers stay but never fire.
- **Curved walls** ("the curved walls have a problem"): the arch/wall/ext buckets were drawn with
  `flatShading`, so a round wall showed as strips. `smoothIndexed(g, COS_WALL)` keeps the index
  (the cut and finish passes need it) and splits a vertex only where faces turn more than 30°, so
  curves shade round and corners stay crisp; materials drop `flatShading` when the geometry has
  normals. The exporter now triangulates non-planar faces at 0.8 (planar ones stay 0.35): a
  re-export from the Revit button also smooths the silhouette.
- **Rugs in irregular rooms** ("no big rug in irregular spaces; none is fine"):
  `irregularForRug` skips a seating group's rug when more than 12% of the room's outline is off the
  rug's square (curved or slanted walls) or the rug would run past the outline. `__walk.rugs()`
  shows `odd` for the skipped ones (116: the 4.46 × 2.62 living rug).
- **Facades** ("cartoonish, no edges or detail, shadows not real"): the sun stood square to one
  facade (flat light, the next facade flat shade). `aimSun` now puts it 35° off the building's own
  axis (`planAxis`), 36° up, on the side nearest the old aim, so faces take different light and
  ledges cast across them. A shadowless `skyFill` from opposite the sun (0.55 outdoors, walk mode,
  day only) separates the shaded faces. Facade faces that keep their Revit colour get a render
  texture: the plaster map at 1.6 m and 7 m, deepened round its mean (`extPlMean`).

## Villa 116, second round: 11 points from the user's walk (2026-12-05)

- **Walking** ("the way is closed" in the back corridor, under the stair and on the roof): 116's
  service corridor and the space under the stair are paving at 0.30, 45 cm under the 0.75 floor; the
  roof has 52 cm drops. `BIG_STEP = 0.55` with `wideAt(x, z, h, dir)`: a step up to 55 cm is
  taken when a wide landing is there (a ledge, not a wall); `MAX_DROP 0.6`. The parapet still blocks.
- **Stair without material**: 116's stair is plain floors in "MARBLE-01" (no "stair" name).
  `stairByShape` finds it by shape (25 cm grid of up-facing faces between storeys, ≥ 5 risers of
  10-23 cm climbing ≥ 1 m), then splits the meshes in its zone: treads crema marble, soffits
  plaster, rails walnut, balusters bronze. `__walk.stairZones()`.
- **Dining pendant too low**: under a ceiling over 4.2 m it hangs at 2.40 m.
- **Curtains on the glazed court**: glass whose far side has walls ahead (< 12 m) and is under 9 m
  side to side is an enclosed court: no curtain. A label like outdoor/terrace/garden/sitting area
  within 4 m beyond keeps the curtain (4006's living room to its outdoor seating).
- **Skirting missing / a stub at a corner**: 116's walls run to the slab and a face whose foot
  steps from 0.30 to 0.75 is cut in slanted triangles, so no triangle had a flat foot. Each face is
  now cut at every floor height it passes (`yc = f + 0.02`); the stub was the next board's open end.
- **Pantry = kitchen**: pantry/تحضير/بانتري rooms and labels are kitchens (a 2 m² minimum for a
  labelled kitchen zone instead of 9). A kitchen or pantry with no counter casework in Revit gets a
  run on its longest solid wall stretch (≥ 1 m), plus the facing wall when 2.2 m or more across;
  pieces lying on the floor (116 upstairs: a 15 cm counter and sink) go inside it.
  `__walk.kitchenFromEmpty()`.
- **Basins**: a Revit vanity unit with its basin up to 1.30 m wide (116 first floor: 0.97) is
  rebuilt like a basin and keeps its width (to 1.2 m).
- **TV**: a look named TV/display/screen/monitor is black glass (`'screen'`).
- **Stripes on the walls**: the cove's wash texture was a second `function washTexture`, which
  replaced the wall washers' arc texture, so each washer showed as a hard rectangle. Renamed
  `coveWashTexture`; the check counts one `washTexture`.
- Audits clean on 116, 4006 and 4067.

## Realism pass: furniture, materials, light (2026-12-05)

User: "more realism for the furniture according to the references; realistic materials; realistic
lighting". The references are the approved boards (`assets/images/*-board/` in the main repo).

- **Relief and sheen** (`RELIEF`, in `triplanar`): every material with a generated texture reads
  the texture's light and dark as height (`triBump`, metres over its range: fabric 3.5 mm, boucle
  6 mm, rug 4 mm, leather 1.5 mm, travertine 1.2 mm, oak 0.6 mm), so it fades by itself with
  distance; fabrics, boucle and rugs also brighten at grazing angles (`triSheen`), the edge a cloth
  shows along a cushion's roll. One `normal_fragment_maps` hook, no extra textures.
- **Linen slub** (`weave`): runs of 2-7 weft rows (and fainter warp columns) a shade lighter or
  darker, so a linen reads as cloth from a couple of metres (single threads are sub-pixel there).
- **Contact shadows** (`buildContactShadows`): every patch is laid on the floor really under it
  (ray down to the floor/pave meshes; up any amount, down at most 15 cm). The dining chairs' patches
  were 48 cm under the floor in all three villas (the chair frame stands on the slab line), so the
  chairs looked as if floating. `__walk.contactMoved()`.
- **AO option works** ("realistic shadows"): `halfAOPass` never copied the SSAO pass's radius and
  depth steps into its shader (SSAOPass does that in its own `render`, which this pass replaces), so
  it ran on an 8 m radius and an 80 cm minimum step. Now 0.5 m and 1.3 cm-1 m: creases between
  cushions, under seats and round legs darken; flat floors stay clean. Still off by default
  (smoothness first, but see below); `__walk.aoPass()`.
- **Light**: indoors the window light (`keyLight`) leads at 0.56 and the bounce from the far side is
  0.62 of it (was 0.85), so a cushion's top, front and side read apart.
- **Dining chairs at the corners** (`clearCorners`): the chairs at the table's short ends step back
  5 cm at a time (up to 30 cm) until clear of the side chairs (116: they crossed at each corner).
- Audits clean on 116, 4006, 4067.

### Shortcomings fixed after the realism pass (2026-12-05)

- **Brass shoes on the dining chair** (NQ-CHR-006): `legs4(..., sabot='metal', sabot_h=.065)` in
  `tools/revit/build-furniture-library.py`; a tall shoe follows the leg's taper (board 02). Re-run
  the script to rebuild the GLBs (only NQ-CHR-006 and `catalog.json` change).
- **Metals stay bright indoors**: walk mode halves the environment reflections (`envScale`); a
  metal (metalness > 0.5) now keeps at least 85%, so brass shoes, taps and handles don't go brown.
- **AO on by default on a desktop** (it was what made the default light flat): measured 9 -> 14 ms
  a frame on 116; `perfWatch` turns it off past 30 ms; phones (`pointer: coarse`) start with it off.
  Day bloom follows the AO setting.
- Audits clean on 116, 4006, 4067.
- **No kitchen tiles in the 4067 dining** (`labelKitchens`): a "Pantry / تحضير" label by the dining
  counter grew into an 0.8 x 5.7 m strip, became a kitchen and tiled the double-height dining wall.
  A label kitchen under 1 m wide is now dropped (`__walk.kitchenSkipped()`); 4006's first-floor
  pantry (1.3 m between walls) and 116's pantry stay.

### Walk keys, curtains at deep windows, facade curves and edges (2026-12-05)

- **Q / E** (as in Lumion): the eye rises / sinks at 1 m/s (3 m/s with Shift), from 40 cm over the
  floor up to 40 m (`W.lift`); C brings it back down; a jump to a spot or a tour stop resets it.
  The walk hint names the keys.
- **Curtains at windows set in a thick wall** (116 living room): 15 cm in front of the glass is
  still under the reveal's head, a "ceiling" 90 cm below the room's. The ceiling is now read out to
  65 cm; where it is higher (by less than 1.5 m: not a double-height void), the curtain and its
  track move just past the reveal and hang from the room ceiling (`why` shows `reveal 0.30`).
- **Curves** (arch soffits, round walls): `smoothIndexed` groups corners by position, not index;
  Revit hands each strip of a curved face over with its own vertices, so they never shared a normal
  and shaded as facets.
- **Facade edges**: walls, exterior walls and arch pieces get their creases computed as one set
  (a corner between two materials was two meshes and drew nothing), with T-joins matched along
  their line; line colours are sRGB (they came out pale as linear) and are pulled 0.3% toward the
  eye so the wall's depth no longer eats half of each line. Exterior/facade lines 0.7, floors and
  ceilings stay faint. Corners Revit models soft (116's boxes have a 20° bevel face) still show
  no line: there is no edge in the geometry.

## Outdoor materials (2026-12-06)

User: water, green areas, outdoor seating areas and interlock had no material (the site read white).
- `outdoorKind(b, look)` reads the Revit material name: `Water` (any group; it was drawn as window
  glass because Revit gives it transparency) → turquoise #4FA3AE, rough 0.03, opacity 0.9, a faint
  `ripple` texture with a 12 mm relief; `GRASS Tall` → `lawn` texture #58763A; `int 1` → `interlock`
  20 x 10 cm running bond #BDB09C (tile 1.2 m); in the paving group only, `mb` / `MARBLE-01` /
  `757 White Matt` → light stone #E6DED1 and wood → decking.
- Paving meshes have no normals: their materials must keep `flatShading` (without it water rendered black).
- Water is never a ceiling/floor finish and gets no outline. Debug: `__walk.looks()` lists every
  material name by group, colour and triangle count.

## Spaces list, dining pendant, floating cove wash (2026-12-06)

- The side panel's list of spaces is hidden (`<div hidden>` round `#kRooms`/`#rooms`); the room labels in the model stay.
- Dining pendant bottom: `max(table top + 1.2, min(2.40, ceiling - 0.70))`, level with the door heads or higher (was table + 0.9 = 1.65 m, then 1.95 m: both hung across the view); double height stays 2.40 m.
- Cove (shadow gap, LED, 75 cm wash): a run is kept only where a wall is 12 cm (±4) from the sample
  point, i.e. on Revit's room boundary. Where the boundary ran in front of the wall the wash hung in
  the air as a pale panel under a dark line (4006 first-floor living; 11 runs dropped in 4006).

## Mirrors (2026-12-06)

- Only the nearest mirror in front of the visitor renders its live `Reflector` (frame loop). The
  others were hidden and the Revit glass behind showed as a pale see-through panel. Every mirror now
  has a stand-in 2 mm behind it (`mirrorBacks`, metal 1, rough 0.06, lit by the environment).
- `dressWetAndKitchen` also takes plain furniture glass (vanity families with a "Glass" material)
  when it lies on a wall (within 10 cm) of a wet room, 80 cm or more above the floor.

## Material review (2026-12-06)

The user asked for GPT to review every material for realism. Codex reviewed the material code
with a contact sheet of 26 samples rendered by the viewer (slab + ball per material), and Gemini
made two reference boards (stone/paint, wood/metal/fabric), kept outside git in the office folder
`assets/images/material-ref-*.jpg`. Applied:
- Ceilings: day self-light 0.58 -> 0.36 (they read as lit panels).
- Floor marble: base #ECE8E2, veins '104,100,98' contrast 1.3 width 1.6, joints .34 / 1.3 px, warm tint #F1EDE7.
- Wet areas: floor porcelain roughness 0.45, wall tiles 0.22 (were 0.32 / 0.14-0.18).
- Upholstery: sofa greige #C4B9A8; boucle is its own palette kind ('boucle' -> pal.boucle #F3EEE6), apart from the linen.
- Metals: champagne brass #B89C70, metalness 1, roughness 0.4 (was yellow #B08D57); bronze #3A2A1D.
- Stone: speckle alpha .06-.20 (was .15-.50); calacatta top roughness 0.2; calacatta feature #DAD3C7.
- Interlock scale 1.2 (scale is the span in metres: 1/1.2 drew 14 x 7 cm pavers).
- Glass envMapIntensity 1.5 (was 2.2); TV and screens metalness 0; sheer emissive 0x1a1916, opacity 0.64; rug bumpScale 0.006.
- Not changed: honey oak #5C2C10 (Codex and the reference read it as orange, but it is the user's own choice; ask before changing).

## Doors and honey oak (2026-12-06)

User: make the door material consistent with the project, and have GPT study it. Codex studied six
door renders against the Gemini boards; Gemini made a reference hallway (office folder
`assets/images/door-ref-honey-oak-hallway.jpg`, with `sheet-doors-before.jpg` / `sheet-doors-after2.jpg`).
- Cause: r128 reads a THREE.Color hex as linear, so HONEY_OAK '#5C2C10' was (0.36, 0.17, 0.06):
  mahogany in shade, orange in the sun; the grain generator drew 70% dark strokes up to 2.5 px
  (printed stripes); the 70 mm casing read as a heavy dark frame.
- Now HONEY_OAK = '#8C5C30', roughness 0.42 (shared by doors, frames, furniture, wardrobes).
  Grain: base #F2F0EB, amplitude 0.4-2.4, strokes '145,138,126' / white at .02-.07, width 0.4-1.3.
  ROUGHNESS_VARIATION wood/woodV 0.08, RELIEF wood/woodV 0.0003.
- Doors: envMapIntensity 0.8, triBump from RELIEF.woodV, grain span 0.5 x 2.0 m; casing 45 mm.
- Hardware: M().metal champagne brass #B89C70, metalness 1, roughness 0.4; opaque metal parts of a
  leaf (the glazed double door's strips) use the same brass.
- Darker alternative if the client wants it: '#60452C' with everything else the same.

## Furniture review (2026-12-06)

User: have GPT review the furniture too, then apply. Codex reviewed ten furniture renders of 4006
against a Gemini living-room reference (office folder `assets/images/furniture-ref-living.jpg`,
`sheet-furniture-before.jpg` / `sheet-furniture-after.jpg`, `beds-after.jpg`). Applied:
- One tone-on-tone palette (linear hex): sofa #C4B9A8, cream/boucle pillows #F3EEE6, the old rust
  and olive pillows #A99B89 / #918778, knit throw #918778, bed upholstery #A99B89, one taupe runner
  #918778 for every bedroom (runO/runN alias runR), lumbar #A99B89; majlis seat #EDE6D9, back
  #A99B89, camel #C4B9A8; warm palette accent #A99B89. Cream lacquer roughness 0.3.
- Relief: fabric 0.0015, boucle 0.0035, leather 0.0008 (were 0.0035 / 0.006 / 0.0015).
- Sofa: seat crown 0.098 / last ring 0.088, cushion gaps 8 mm, tailored base radius 0.045, arm
  radius 0.055; majlis piping a 3.5 mm fabric welt in the back colour (was a brass rail).
- Beds: mattress on the base (was sunk 4 cm), mTop = base + 0.24, sleeping pillows lie down.
  Library beds (catalog 'cushion' role) render as ivory linen #E8E0D3; every library metal is the
  champagne brass (metalness 1); library lacquer at least 0.3 rough. catalog.json is untouched
  (the override is in libMaterials).
- Coffee and side tables: calacatta tops (were beige travertine). Rug bumpScale 0.0015.
- Not done (open): a draped duvet mesh, the TV sideboard's proportions, rug fringe length.

## Realism pass and Dusk (2026-12-08, commit 0d7cd50)
After the "Villa Qamar" reel (lumen_studio.dev) the user asked for its realism, not a reel.
- Day indoors: exposure 0.70 (was 0.72), fill = 0.45 of the window light (was 0.62), hemi 0.11,
  warm key #FFEBD4, warm fill #FFE4C8, warm bounce under a roof (hemi 1, 0.93, 0.84).
- Grade vignette 0.48 (was 0.3), warmer highlights. SSAO kernelRadius 0.7 (0.85 left a halo over
  sofa backs), AO mix threshold 0.07, strength 1.35, capped at 0.75. Contact shadows get a tight
  core, opacity 0.7.
- Night is now Dusk ("مغرب"): blue-hour sky with an afterglow on the horizon, few stars, blue-hour
  env map, warm key/fill (#FFC78F at 0.2) and hemi #B08A62 while walking. S.night still names it.

## Opening screen and "Enter the villa" (2026-12-08)
After the "Rivermere" reel: pick a tower, then "Step inside".
- On load (MESH, an outside, no ?at=, not ?intro=off) the viewer enters walk mode under an overlay
  (#intro, class .introing on #app hides the dock, title, HUD, walk controls, levels and the side
  panel) and a drone orbit (droneFrame) circles the house in walk mode's light and sky.
- "ادخل المبنى" (enterVilla; was "ادخل الفيلا" until 2026-12-19: our projects are also buildings and hospitals): a 3.6 s quadratic arc (flyFrame) down to arrival(), then walking.
  arrival(): the widest plot gate, 5.5 m in on the house's side (moved to ~9 m short of the house
  when the gate is far); with no gate, on the line from the house centre to the first exterior
  view: walls with open sky behind are crossed (the last bounds the spot), the house edge is where
  something is overhead, the visitor stands 11 m out from it. houseBox() = upper-floor slabs (the
  ground slabs can hold the whole site's paving).
- "استكشف المجسم" = mode(false). Checked: 4006 lands at the gold main door, 4067 full facade,
  116 in its narrow front yard (the curved bay reads close). Debug: __walk.arrival().

## Material and bedding refinement (2026-12-08)

Combined with the current daylight, dusk, opening sequence and soft shadows.
- Floor marble keeps the light base and 120 cm module, with vein contrast 1.48 instead of 1.3.
- Plaster clouds and brush marks are quieter at the same texture resolution.
- Procedural beds and four catalog beds now use continuous draped bedding with a turned fold. The
  regenerated desktop and mobile assets are smaller. Catalog model requests use the asset size as a cache version.
- Visual comparison and in-view audit remain pending unless recorded separately.

## Local viewer review (2026-12-11)

Uncommitted preview includes softer AO and dusk lighting, pantry placement, ceiling gap
sampling, framing for stills, and saved camera routes with video recording. Claude reported
walk audit passing on 116, 4006 and 4067 for the reviewed snapshot. Actual route video download
still needs a browser check.

Warm wall ceramic now uses a quiet 60 x 120 cm grid with nominal 2 mm joints close to the tile
colour. Removed the horizontal streaks from the wall texture. Presentation and furniture
checks passed. Before/after images and a fresh walk audit for this material change are pending.

## 2026-12-12 — خطة التطوير المحلية

نقطة الرجوع `showcase-before-plan` عند `cca8e4f`. فرع الخطة `feat/showcase-plan-2026-12`. الحالة محلية فقط.

| المرحلة | الحالة | Commit | أرقام قبل/بعد |
|---|---|---|---|
| نقطة الرجوع | شغل الكاميرا والفيديو والصور والسيراميك | cca8e4f | لا يوجد خط أساس مقاس |
| 0 | نموذج أولي للقياس محفوظ خارج المستودع؛ تعذر إكمال بوابة المتصفح | — | غير مقاسة |
| 1 | لم تُنفذ | — | غير مقاسة |
| 2 | لم تُنفذ؛ تقرير الفرش لكل فيلا غير متاح | — | غير مقاسة |
| 3 | لم تُنفذ | — | غير مقاسة |

السيراميك: عراميس 3 بكسل، خشونة 0.20، لون أدفأ وتفاوت بسيط. تمت مقارنة 116 بصريًا من زاوية ثابتة؛ مقارنة 4006 ومجموعة الخمس زوايا غير مكتملة. رجع audit بقيمة true على 116 و4006 و4067 عند فحص السيراميك. تعطل التحكم في المتصفح أثناء التحقق من نموذج القياس؛ تمت إعادة ملفات العارض لنسخة نقطة الرجوع، وحُفظ النموذج الأولي خارج المستودع في showcase-plan-renders/phase-0-perf-draft.patch.

للمعاينة محليًا: `$env:PORT=4176; node scripts/serve.mjs` ثم `http://127.0.0.1:4176/showcase/?p=villa-4006&debug`. بدائل البلوط والدواليب لم تُنفذ بعد.

## 2026-12-12 — استئناف المرحلة 0

- خادم Node محلي على 4177 شغّل أداة الالتقاط من نفس عنوان العارض وحفظ النتائج خارج الريبو. اتصلح تشغيل debug بعد التنقل التلقائي بين الفلل لما الرابط يكتب القيمة كـ debug=.
- العارض سجّل قياسات الكمبيوتر في تاب ظاهر على 116 و4006 و4067. كل زاوية اتقاست على 120 إطار متزامن مع GPU. الأرقام وتوقيت مراحل التحميل في SHOWCASE-PERF.md.
- audit رجّع ok:true على التلات فلل بعد إضافة القياس. المقارنة المرئية على نسخة 470eda5 مقابل السيراميك الحالي، والكاميرات المتطابقة محفوظة في ملفات run.json خارج الريبو. نسخة المقارنة أقدم من تحسينات النهارده التانية زي تخفيف الـ bloom وAO، فالإضاءة فيها مختلفة بجانب فرق السيراميك.
- المعاينة المحلية: http://127.0.0.1:4177/showcase/?p=villa-4006&debug&perf . افتح التجوّل واضغط «قياس الأداء».
- محاكاة تبطيء المعالج 4× وقياس الموبايل الحقيقي لسه ما اتعملوش.

## 2026-12-12 — استكمال خطة العرض

| المرحلة | النتيجة | Commit |
|---|---|---|
| 0 | قياسات الكمبيوتر و5 زوايا متطابقة لكل فيلا، وaudit ناجح للثلاث. محاكاة CPU 4× لم تكتمل | 6dc5561 |
| 1 | تغييرات الأداء اتراجعت بعد زيادة زمن زاوية 4006 من 18.1 إلى 24.2 ms. القياسات في SHOWCASE-PERF.md | — |
| 2 | مسودة تقرير الفرش وبدائل البلوط والدواليب محلية. تحكم المتصفح المحلي غير متاح، ونتائج الفرش والصور بوابة مفتوحة | — |
| 3 | مسودة استعادة WebGL عند فقد سياق الرسم. التحقق الفعلي من الاستعادة وaudit للنسخة الحالية لسه مفتوحين | — |

المعاينة المحلية على 4177. إعدادات المقارنة في المسودة: `?p=villa-4006&oak=dark` و`?p=villa-4006&kitchen=white`. القيم الحالية هي الافتراضية. الصور والتقارير الخام خارج المستودع في `C:/Users/younes/Documents/Codex/showcase-plan-renders`.

### 2026-12-12 — تحسين أول حالة فرش خام

تصدير 4067 القديم فيه 7 أصص Rubber Plant يرفضها شرط vase العام. أضفنا بديل أوراق عريضة داخل أبعاد كل أصيص، مع الاحتفاظ بارتفاع القاعدة وموقعها وإتاحة الرجوع للهندسة الأصلية بتبديل الفرش. القاعدة تتطلب اسمًا صريحًا وأبعادًا مناسبة، وبتطبق على العناصر القديمة اللي تصديرها بدون نوع. التحقق البصري وaudit للنسخة دي منتظرين.

ربطت باقي عائلات النباتات الخام المؤكدة في تصدير 4067 القديم بالعارض: 6 أصص سيراميك بورق كثيف وأصيص زجاج بأوراق عريضة. الجرد الكامل للتصدير فيه 8 Rubber Plant، وتصحيح العدد السابق يخص الجرد فقط. البدائل تستخدم أوراق وسيقان instanced وخامات العارض الحالية. جرد بيانات التصدير يوضح العائلات غير المصنفة، وفشل بناء بديل لقطعة مصنفة يحتاج تقرير العارض الحي.

## Export choices and diba fixes (2026-12-19)

- The Revit button asks, each remembered in the work folder: the ceiling the viewer opens with (`ceiling.txt`), with or without the NITAQ brand (`brand.txt`), with or without curtains (`curtains.txt`). `showcase_build.mjs` args 6-8: `cove|revit`, `brand|nobrand`, `curtains|nocurtains`; the data then carries `ceiling: "revit"`, `brand: false`, `curtains: false`.
- No brand: the link opens `showcase/view.html` (generated from index.html by `showcase-bump-version.mjs`: neutral title and link preview, no logo, icon, WhatsApp, booking or "notes to NITAQ"). Any link turns brand-free by `/showcase/?v=` → `/showcase/view.html?v=`. The address itself still reads nitaqengineering.github.io.
- A lift landing door (grey, no wood material, in the opening of a room named lift / elevator / مصعد / أسانسير) is brushed steel, not the door oak.
- Ceilings exported as undersides only get an outline where the ceiling steps to another height (`ceilOutline`); not where a ceiling runs into a wall. The shadow gap is hidden under the original ceiling and stands 5 mm off the wall.
- A curtain pocket (a slot of 25 cm or less in the ceiling near the glass) holds the curtain: it hangs from the room ceiling height with its head in the slot, never from the slab above.
