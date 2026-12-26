// NITAQ Showcase — reading a villa's names: storeys, rooms and plan labels, whoever drew the model.
//
// Every office names its levels and rooms its own way ("GR", "GFL", "DH-GF +0.00", "Level 1",
// "الدور الأرضي"; "BATH", "W.C 2", "Powder Room"). The showcase builds by those names: bathrooms get
// tiles on all their walls, bedrooms curtains, the roof none. Kept in one place, tested by
// scripts/check-showcase-export.mjs, so a new model does not need a fix of its own.

// Common Revit level names → viewer names, used when the config does not name a level.
const STOREY = [
  ['basement', /^(b|basement|bsmt|lower ground)\b|قبو|بدروم|سرداب/i, 'Basement', 'القبو'],
  ['ground', /^(gr|gf|gfl|g|ground|l0?0)\b|[أا]رضي/i, 'Ground Floor', 'الطابق الأرضي'],
  ['first', /^(1st|1f|ff|ffl|first|l0?1)\b|(?:^|\s)(?:ال)?[أا]ول(?:\s|$)/i, 'First Floor', 'الطابق الأول'],
  ['second', /^(2nd|2f|sf|sfl|second|l0?2)\b|(?:^|\s)(?:ال)?ثاني(?:\s|$)/i, 'Second Floor', 'الطابق الثاني'],
  ['third', /^(3rd|3f|third|l0?3)\b|(?:^|\s)(?:ال)?ثالث(?:\s|$)/i, 'Third Floor', 'الطابق الثالث'],
  ['roof', /^(rf|roof|upper roof|top roof)\b|سطح|روف/i, 'Roof', 'السطح']
];
const KINDS = Object.fromEntries(STOREY.map(([k, , en, ar]) => [k, [en, ar]]));

// "DH-GF +0.00" → "GF", "00-Ground" → "Ground"
const bare = (name) => String(name || '').trim().replace(/\s*[+-]?\s*\d+\.\d+\s*(m)?$/i, '').replace(/^(?:[a-z]{1,4}|\d{1,2})\s*[-_.]\s*(?=[a-z\u0600-\u06ff\d])/i, '').trim();
export function storeyKind(name) {
  const raw = String(name || '').trim();
  const hit = STOREY.find(([, re]) => re.test(raw)) || STOREY.find(([, re]) => re.test(bare(raw)));
  return hit ? hit[0] : null;
}

const polyArea = (p) => Math.abs((p || []).reduce((a, q, i) => { const r = p[(i + 1) % p.length]; return a + q[0] * r[1] - r[0] * q[1]; }, 0)) / 2;

// Text on a plan is not always the name of a space: areas, titles, neighbours and roads, dimensions.
const NOT_SPACE = /\d\s*(?:sq\.?\s*f|sq\.?\s*m|m2|m²|sqm|sft)|\barea\s*[=:]|^\s*(?:area|gfa|bua)\b|\bexist(?:ing|\.)|\bsikka\b|\broad\b|\bstreet\b|\bplot\b|\bneighbou?r|\bset\s?back|\bscale\b|\bg\s*\+\s*\d|\b(?:ff|gf|majlis|roof)\s+rf\b|\bvilla\b|\bnorth\b|\bnote[s:]?\b|\bslope\b|\blvl\b|\bffl\b|\bssl\b|شارع|سكة|جار|ارتداد|مساحة/i;
export function isSpaceLabel(text) {
  const t = String(text || '').trim();
  if (t.length < 2 || t.length > 40) return false;
  if (!/[a-z\u0600-\u06ff]{2}/i.test(t)) return false; // a dimension, a mark, a number
  return !NOT_SPACE.test(t);
}
const ROOF_SPACE = /roof|terrace|sitting|seating|pool|garden|lounge|bbq|gym|laundry|سطح|تراس|جلسة|مسبح|حديقة/i;

// Plans keep texts of an older scheme beside the drawing (villa 107: every space name stood 120 m from the house, and
// the visitor started in the desert). A name counts only over the storey it names, or right beside it.
function besideHouse(l) {
  const pts = [...(l.rooms || []).flatMap((r) => r.poly || []), ...(l.walls || []).flatMap((w) => [w.a, w.b]),
    ...(l.slabs || []).filter((s) => polyArea(s.poly) < 1500).flatMap((s) => s.poly)];
  if (!pts.length) return () => true;
  const x = pts.map((p) => p[0]), y = pts.map((p) => p[1]), far = 6;
  const [x0, x1, y0, y1] = [Math.min(...x) - far, Math.max(...x) + far, Math.min(...y) - far, Math.max(...y) + far];
  return (n) => n.x >= x0 && n.x <= x1 && n.y >= y0 && n.y <= y1;
}

// Which levels the presentation shows, in order, and what each is called.
export function pickLevels(levels, cfg = {}) {
  const info = levels.map((l) => {
    const kind = storeyKind(l.name);
    const near = besideHouse(l);
    const labels = (l.notes || []).filter((n) => isSpaceLabel(n.text) && near(n) && (kind !== 'roof' || (l.rooms || []).length || ROOF_SPACE.test(n.text)));
    return {l, kind, labels, named: (l.rooms || []).length + labels.length, slab: Math.max(0, ...(l.slabs || []).map((s) => polyArea(s.poly)))};
  });
  let main;
  if (cfg.main) main = info.filter((i) => cfg.main.includes(i.l.name));
  else {
    main = info.filter((i) => (i.l.rooms || []).length || i.kind || (i.labels.length && i.slab > 20));
    // one storey is often several Revit levels (structure, finish, a raised lobby): the one with the names stays
    main = main.filter((i) => i.named || !main.some((j) => j !== i && j.named && Math.abs(j.l.elevation - i.l.elevation) < 1.5));
    // two empty levels of one storey: the finished one, the higher, stays
    main = main.filter((i) => i.named || !main.some((j) => j !== i && !j.named && j.l.elevation > i.l.elevation && j.l.elevation - i.l.elevation < 1.5));
    if (!main.length) main = info.filter((i) => i.slab > 20); // nothing named at all: the slabs still show the house
  }
  // names: the config's, else what the level's own name says, else its place in the house
  const names = new Map(), used = new Set();
  main.forEach((i) => {
    if (cfg.levelNames && cfg.levelNames[i.l.name]) { names.set(i, cfg.levelNames[i.l.name]); used.add(cfg.levelNames[i.l.name][0]); return; }
    if (i.kind && !used.has(KINDS[i.kind][0])) { names.set(i, KINDS[i.kind]); used.add(KINDS[i.kind][0]); }
  });
  const order = ['basement', 'ground', 'first', 'second', 'third'];
  const base = main.findIndex((i) => i.kind === 'ground');
  const g = base >= 0 ? base : main.reduce((b, i, k) => (b < 0 || Math.abs(i.l.elevation - 0.4) < Math.abs(main[b].l.elevation - 0.4) ? k : b), -1);
  main.forEach((i, k) => {
    if (names.has(i)) return;
    const kind = k === main.length - 1 && k > g && !i.named ? 'roof' : k < g ? 'basement' : order[1 + k - g];
    if (kind && !used.has(KINDS[kind][0])) { names.set(i, KINDS[kind]); used.add(KINDS[kind][0]); } else names.set(i, [i.l.name, i.l.name]);
  });
  return main.map((i) => ({level: i.l, labels: i.labels, name: names.get(i)[0], nameAr: names.get(i)[1]}));
}

// A room's kind from its name (the type set in Revit wins, see showcase_export.py). First match wins:
// "Master Bath" is a bathroom, "Bedroom Dress" a dressing room, "Guest Majlis" a majlis.
const TYPES = [
  ['wet', /\bbath|bath\b|\bw\s*[./]?\s*c\b|\btoi(?:l|\b)|\bshower|\bpowder|\blava?(?:tory)?\b|\brest\s?room|\ben-?\s?suite|\bwash(?!ing|er)|حمام|دورة|مرحاض|تواليت|مغسل|مغاسل/i],
  ['kitchen', /kitch|pantry|مطبخ|مطابخ|بانتري|تحضير/i],
  ['service', /\bdress|closet|wardrobe|walk[\s-]?in\b|ملابس|خزانة/i],
  ['majlis', /maj[l]?[ie]?[ls]+[ie]?s\b|majlis|majles|diwan|مجلس|ديوان/i],
  ['bedroom', /\bbed|\bmaster\s*(?:suite|room|rm)|\bguest\s*(?:room|suite|rm)|نوم|غرفة\s*ضيوف/i],
  ['dining', /dining|طعام|سفرة/i],
  ['service', /\bmaid|laundr|\bwashing|\bstor(?:e|age)\b|driver|\blift\b|elevator|cctv|\bguard|\biron(?:ing)?\b|\belect|\bmech|\bpump|\bshaft|\bduct|\bserver|lockers?\b|\bnanny|خادم|غسيل|مخزن|سائق|حارس|مصعد|كهرباء|مضخ|كوي/i],
  ['living', /living|family|sitting|salon|saloon|lounge|office|study|library|معيشة|صالة|صالون|جلسة|مكتب|عائل/i],
  ['terrace', /terrace|balcon|veranda|porch|patio|تراس|شرفة|بلكون|برندة/i]
];
export function roomType(name) {
  const n = String(name || '').replace(/[_]+/g, ' ').trim();
  const hit = TYPES.find(([, re]) => re.test(n));
  return hit ? hit[0] : 'hall';
}

// English → Arabic for common room names (matched on the normalised name).
const AR = {
  'bedroom': 'غرفة نوم', 'bed room': 'غرفة نوم', 'master bedroom': 'غرفة النوم الرئيسية', 'master bed room': 'غرفة النوم الرئيسية', 'guest bedroom': 'غرفة نوم الضيوف',
  'bath': 'حمام', 'bathroom': 'حمام', 'bath room': 'حمام', 'master bath': 'الحمام الرئيسي', 'master bathroom': 'الحمام الرئيسي', 'toil': 'دورة مياه', 'powder room': 'دورة مياه الضيوف', 'powder': 'دورة مياه الضيوف',
  'toilet': 'دورة مياه', 'toi': 'دورة مياه', 'wc': 'دورة مياه', 'w.c': 'دورة مياه', 'w/c': 'دورة مياه', 'shower': 'دش', 'wash': 'مغسلة', 'wash room': 'مغسلة', 'washroom': 'مغسلة',
  'dress': 'غرفة ملابس', 'dressing': 'غرفة ملابس', 'dressing room': 'غرفة ملابس', 'dress room': 'غرفة ملابس', 'wardrobe': 'خزانة ملابس', 'closet': 'خزانة ملابس', 'walk in closet': 'غرفة ملابس', 'walk-in closet': 'غرفة ملابس',
  'f. dress': 'ملابس', 'm. dress': 'ملابس', 'dress female': 'ملابس سيدات', 'dress male': 'ملابس رجال', 'majlis': 'المجلس', "men's majlis": 'مجلس الرجال', 'men majlis': 'مجلس الرجال', "women's majlis": 'مجلس السيدات', 'ladies majlis': 'مجلس السيدات', 'family majlis': 'مجلس العائلة',
  'living': 'المعيشة', 'living room': 'المعيشة', 'living area': 'المعيشة', 'living hall': 'المعيشة', 'family living': 'معيشة العائلة', 'family hall': 'صالة العائلة', 'family': 'صالة العائلة', 'family room': 'صالة العائلة', 'family sitting': 'جلسة العائلة',
  'dining': 'الطعام', 'dining room': 'غرفة الطعام', 'dining area': 'الطعام', 'dining hall': 'صالة الطعام', 'dining / game': 'طعام / ألعاب', 'kitchen': 'المطبخ', 'dirty kitchen': 'مطبخ خدمة', 'show kitchen': 'مطبخ العرض', 'open kitchen': 'مطبخ مفتوح', 'pantry': 'تحضير', 'store': 'مخزن', 'storage': 'مخزن', 'store room': 'مخزن',
  'laundry': 'غسيل', 'laundry room': 'غسيل', 'iron': 'كوي', 'ironing': 'كوي', 'maid': 'غرفة الخادمة', 'maid room': 'غرفة الخادمة', 'maid rm': 'غرفة الخادمة', "maid's room": 'غرفة الخادمة', 'driver': 'غرفة السائق', 'driver room': 'غرفة السائق', 'driver rm': 'غرفة السائق', "driver's room": 'غرفة السائق',
  'office': 'مكتب', 'study': 'مكتب', 'library': 'مكتبة', 'meeting room': 'غرفة اجتماعات', 'lift': 'مصعد', 'elevator': 'مصعد', 'f- lift': 'مصعد', 'stair': 'الدرج', 'stairs': 'الدرج', 'staircase': 'الدرج', 'st': 'الدرج', 'lobby': 'بهو', 'lift lobby': 'بهو المصعد', 'corridor': 'ممر', 'hall': 'صالة', 'foyer': 'بهو المدخل', 'entrance': 'المدخل', 'entrance lobby': 'بهو المدخل', 'entry': 'المدخل',
  'cctv room': 'غرفة المراقبة', 'cctv. room': 'غرفة المراقبة', 'pump room': 'غرفة المضخات', 'gym': 'نادي رياضي', 'sauna': 'ساونا', 'sawna': 'ساونا', 'jacuzzi': 'جاكوزي', 'jakozi': 'جاكوزي', 'pool': 'مسبح', 'swimming pool': 'مسبح', 'cinema': 'سينما', 'game room': 'غرفة ألعاب', 'gaming': 'ألعاب', 'games': 'ألعاب', 'lockers': 'خزائن', 'prayer room': 'مصلى', 'garage': 'جراج', 'car shed': 'مظلة سيارات',
  'terrace': 'تراس', 'balcony': 'شرفة', 'outdoor sitting area': 'جلسة خارجية', 'outdoor sitting': 'جلسة خارجية', 'guest room': 'غرفة ضيوف', 'trophy rm': 'غرفة الجوائز', 'sitting': 'جلسة', 'sitting area': 'جلسة',
  'double height': 'ارتفاع مزدوج', 'double hight': 'ارتفاع مزدوج', 'doube height': 'ارتفاع مزدوج', 'void': 'ارتفاع مزدوج', 'roof': 'سطح', 'garden': 'حديقة'
};
export const title = (s) => s.toLowerCase().replace(/(^|[\s/(-])([a-z])/g, (m, a, b) => a + b.toUpperCase());
export function arabicName(name) {
  const k = String(name || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (/[\u0600-\u06ff]/.test(k)) return String(name).trim();
  const look = (s) => AR[s] || AR[s.replace(/\.$/, '')] || AR[s.replace(/\broom\b|\brm\b\.?/g, '').trim()];
  const num = k.match(/^(.*?)[\s#-]*(?:no\.?\s*)?(\d{1,2})$/); // "Bath 2", "Bedroom-03"
  return look(k) || (num && look(num[1].trim()) ? `${look(num[1].trim())} ${+num[2]}` : title(String(name || '').trim()));
}
