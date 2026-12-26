// NITAQ Showcase — check a built villa before it goes to the cloud (the Revit button runs it
// between "build" and "upload"; the office can run it by hand too).
//
//   node tools/revit/showcase_check.mjs <slug> [dataDir]
//
// The last output line is JSON: { ok, errors: [...], warnings: [...], stats: {...} }.
// errors stop the upload (the owner would see a broken villa); warnings are shown and the
// engineer decides. Messages are Arabic first, for the engineer at the Revit PC.
import {readVilla} from './showcase_publish.mjs';

export const LIMITS = {binMB: 48, warnBinMB: 25, triangles: 3e6, warnTriangles: 1.5e6};
const MAIN = /majlis|living|family|sitting|dining|bed|master|مجلس|معيشة|جلسة|طعام|نوم/i;

export function checkVilla(villa) {
  const d = villa.data, errors = [], warnings = [], notices = []; // notices are told, and never stop or ask
  const say = (list, ar, en) => list.push({ar, en});
  const levels = Array.isArray(d.levels) ? d.levels : [];
  const rooms = levels.flatMap((l) => l.rooms || []), notes = levels.flatMap((l) => l.notes || []);
  const binMB = villa.bin ? villa.bin.length / 1048576 : 0;
  const triangles = d.mesh ? (d.mesh.buckets || []).reduce((s, b) => s + (b.count || 0) / 3, 0) : 0;
  const stats = {levels: levels.length, rooms: rooms.length, labels: notes.length, views: (d.views || []).length,
    furniture: (d.furniture || []).length, binMB: +binMB.toFixed(1), triangles: Math.round(triangles)};

  if (!levels.length) say(errors, 'مفيش ولا مستوى في الموديل.', 'No levels in the model.');
  if (!d.mesh) say(errors, 'المجسّم ما اتصدّرش (مفيش mesh).', 'No 3D model was exported.');
  else if (!triangles) say(errors, 'المجسّم فاضي (صفر مثلثات).', 'The 3D model is empty.');
  if (binMB > LIMITS.binMB) say(errors, `ملف المجسّم ${binMB.toFixed(1)} م.ب، أكبر من حد السحابة (${LIMITS.binMB}). خبّي العناصر التفصيلية الزايدة في الفيو.`, `Model file ${binMB.toFixed(1)} MB is over the cloud limit.`);
  else if (binMB > LIMITS.warnBinMB) say(warnings, `ملف المجسّم ${binMB.toFixed(1)} م.ب: هيفتح ببطء على الموبايل.`, `Model file ${binMB.toFixed(1)} MB: slow on phones.`);
  if (triangles > LIMITS.triangles) say(errors, `المجسّم ${Math.round(triangles / 1e3)} ألف مثلث: تقيل جدًا على الأجهزة العادية.`, 'Too many triangles for ordinary devices.');
  else if (triangles > LIMITS.warnTriangles) say(warnings, `المجسّم ${Math.round(triangles / 1e3)} ألف مثلث: ممكن يتقل على الموبايل.`, 'Many triangles: may be slow on phones.');

  const named = rooms.length + notes.length;
  if (!named) say(warnings, 'مفيش غرف (Rooms) ولا أسماء فراغات فوق مسقط الفيلا: العرض هيطلع من غير أسماء ولا جولة، والحمامات والمطبخ مش هيتعرفوا. حط Rooms في Revit وصدّر تاني.', 'No rooms or space labels over the house.');
  else if (!rooms.length) say(warnings, 'مفيش Rooms في Revit، الأسماء جاية من نصوص المساقط بس. المساحات مش هتظهر.', 'No Revit rooms; names come from plan text only (no areas).');
  if (named && ![...rooms, ...notes].some((r) => MAIN.test(`${r.name || ''} ${r.nameAr || ''} ${r.type || ''}`)))
    say(warnings, 'مفيش ولا فراغ رئيسي باسم معروف (مجلس/معيشة/طعام/نوم): الجولة والستاير والسقف الساقط محتاجين الأسماء دي.', 'No main space with a known name (majlis/living/dining/bedroom).');
  levels.forEach((l) => {
    if (/roof|basement|سطح|قبو|بدروم/i.test(`${l.id} ${l.name || ''} ${l.nameAr || ''}`)) return; // usually empty on purpose
    if ((l.rooms || []).length + (l.notes || []).length === 0 && (l.slabs || []).length) say(warnings, `الدور "${l.nameAr || l.name || l.id}" فيه بلاطة من غير أي غرفة أو اسم.`, `Level ${l.id} has a slab but no rooms or labels.`);
  });
  rooms.filter((r) => !(r.area > 0.5)).forEach((r) => say(warnings, `الغرفة "${r.name}" مساحتها صفر تقريبًا (Room مش مقفول؟).`, `Room "${r.name}" has no area (not enclosed?).`));
  const x = d.exportInfo || {};
  if (x.sectionBox) say(warnings, 'الـ 3D View اللي اتصدّر عليه Section Box شغّال: ممكن جزء من الفيلا يكون مقصوص. اقفله وصدّر تاني.', 'The exported 3D view has an active section box.');
  if (x.links) say(warnings, `فيه ${x.links} ملف Revit مربوط (Link): بيظهر كمجسّم بس، من غير غرف ولا تشطيبات. لو فيه جزء من الفيلا اعمله Bind.`, `${x.links} linked Revit model(s): shown as plain geometry.`);
  if ((x.stillHidden || []).length) say(warnings, `مخفي في كل مشاهد الـ 3D ومش هيظهر في العرض: ${x.stillHidden.join('، ')}. أظهره في مشهد {3D} وصدّر تاني.`, 'Categories hidden in every 3D view are missing from the showcase.');
  else if ((x.viewHid || []).length && x.viewFrom !== x.view) say(notices, `المشهد المفتوح "${x.viewFrom}" مخفي فيه: ${x.viewHid.join('، ')}. العرض اتاخد من مشهد "${x.view}" عشان الفيلا تظهر كاملة.`, 'The open view hides part of the house; another 3D view was exported.');
  if (x.skipped) say(warnings, `${x.skipped} عنصر في الموديل Revit ما قدرش يقراهم، واتساب مكانهم فاضي${(x.skippedNames || []).length ? ': ' + x.skippedNames.join('، ') : ''}.`, `${x.skipped} element(s) could not be read and were left out.`);
  if (x.step > 3) say(warnings, `الموديل عريض جدًا، فدقة التفاصيل ${x.step} مم: قلّل العناصر البعيدة في الـ 3D View.`, `The model is very wide: detail is rounded to ${x.step} mm.`);
  (x.lostImages || []).slice(0, 8).forEach((n) => say(warnings, `صورة الخامة "${n}" مش موجودة على الجهاز ده.`, `Image of material "${n}" was not found on this PC.`));
  if (levels.length > 4) say(warnings, `الفيلا فيها ${levels.length} أدوار: راجع تشطيب الدور الأخير في المعاينة.`, 'More than four levels: check the top one.');
  if (!(d.views || []).length) say(warnings, 'مفيش مشاهد 3D (Camera views) في الموديل: الجولة هتمشي على الغرف نفسها.', 'No Revit camera views; the tour uses the rooms.');
  if (!(d.furniture || []).length) say(warnings, 'مفيش فرش في الموديل.', 'No furniture in the model.');
  return {ok: !errors.length, errors, warnings, notices, stats};
}

if (import.meta.main) {
  const [slug, dir] = process.argv.slice(2);
  try {
    const report = checkVilla(await readVilla(slug, dir || 'public/showcase/data'));
    for (const e of report.errors) console.log('ERROR  ' + e.ar);
    for (const w of report.warnings) console.log('WARN   ' + w.ar);
    console.log(JSON.stringify(report));
    process.exitCode = report.ok ? 0 : 1;
  } catch (err) {
    console.log(JSON.stringify({ok: false, errors: [{ar: 'تعذّر قراءة العرض: ' + err.message, en: err.message}], warnings: [], stats: {}}));
    process.exitCode = 1;
  }
}
