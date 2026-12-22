# -*- coding: utf-8 -*-
# NITAQ Showcase — read rooms, floor slabs, walls, doors and windows from the open
# Revit model and return them in the shape public/showcase/data/*.js expects (metres).
# Read-only: run through the pyRevit agent (run_query). IronPython 2.7 and CPython.
# Curtain walls are exported as glass panels and cut as window openings in their host.
from pyrevit.api import DB
import re

FT = 0.3048
r3 = lambda v: round(v * FT, 3)


def eid(e):
    i = e.Id
    return int(i.IntegerValue if hasattr(i, 'IntegerValue') else i.Value)  # Revit 2026: Value is Int64, which json cannot write


def bip(el, name):
    p = el.get_Parameter(getattr(DB.BuiltInParameter, name)) if el else None
    return p.AsDouble() if p and p.HasValue else None


def size(inst, names):
    for src in (inst, inst.Symbol):
        for n in names:
            v = bip(src, n)
            if v:
                return v
    return None


def room_type(name):
    n = (name or '').lower()
    for key, words in (
        ('wet', ('bath', 'w/c', 'wc', 'toil', 'wash', 'حمام', 'دورة')),
        ('bedroom', ('bed', 'نوم')),
        ('majlis', ('majlis', 'مجلس')),
        ('kitchen', ('kitchen', 'pantry', 'مطبخ')),
        ('dining', ('dining', 'طعام')),
        ('living', ('living', 'family', 'office', 'معيشة', 'صالة')),
        ('service', ('maid', 'laundry', 'store', 'driver', 'lift', 'cctv', 'dress', 'خادمة', 'غسيل', 'مخزن')),
        ('terrace', ('terrace', 'balcony', 'تراس', 'شرفة')),
    ):
        if any(w in n for w in words):
            return key
    return 'hall'


# An explicit room type set in Revit wins over the name guess: a room parameter "NITAQ Type"
# (or "NITAQ_Type"), else the room's Department, holding one of the keys below (English or Arabic).
TYPE_WORDS = {
    'wet': ('wet', 'bath', u'حمام'), 'bedroom': ('bedroom', u'نوم'), 'majlis': ('majlis', u'مجلس'),
    'kitchen': ('kitchen', u'مطبخ'), 'dining': ('dining', u'طعام'), 'living': ('living', u'معيشة', u'صالة'),
    'service': ('service', u'خدمات', u'خدمة'), 'terrace': ('terrace', 'outdoor', u'تراس', u'خارجي'), 'hall': ('hall', u'ممر', u'موزع'),
}


def explicit_type(rm):
    vals = []
    for n in ('NITAQ Type', 'NITAQ_Type'):
        p = rm.LookupParameter(n)
        if p and p.HasValue:
            vals.append(p.AsString() or p.AsValueString() or '')
    p = rm.get_Parameter(DB.BuiltInParameter.ROOM_DEPARTMENT)
    if p and p.HasValue:
        vals.append(p.AsString() or '')
    for v in vals:
        v = (v or u'').strip().lower()
        for key, words in TYPE_WORDS.items():
            if v in words:
                return key
    return None


def zrange(el, lv):
    bb = el.get_BoundingBox(None)
    if not bb:
        return None
    return r3(bb.Min.Z - lv.Elevation), r3(bb.Max.Z - bb.Min.Z)


def loop_poly(loop):
    poly = []
    for c in loop:
        for pt in c.Tessellate():
            xy = [r3(pt.X), r3(pt.Y)]
            if not poly or poly[-1] != xy:
                poly.append(xy)
    if len(poly) > 1 and poly[0] == poly[-1]:
        poly.pop()
    return poly


def poly_area(p):
    return abs(sum(p[i][0] * p[(i + 1) % len(p)][1] - p[(i + 1) % len(p)][0] * p[i][1] for i in range(len(p)))) / 2


is_curtain = lambda w: w.WallType.Kind == DB.WallKind.Curtain
DOORS, WINDOWS = DB.ElementId(DB.BuiltInCategory.OST_Doors), DB.ElementId(DB.BuiltInCategory.OST_Windows)

levels = sorted(DB.FilteredElementCollector(doc).OfClass(DB.Level), key=lambda l: l.Elevation)
lv_by_id = dict((eid(l), l) for l in levels)
opts = DB.SpatialElementBoundaryOptions()
all_rooms = list(DB.FilteredElementCollector(doc).OfCategory(DB.BuiltInCategory.OST_Rooms).WhereElementIsNotElementType())
all_walls = list(DB.FilteredElementCollector(doc).OfClass(DB.Wall))
all_floors = list(DB.FilteredElementCollector(doc).OfCategory(DB.BuiltInCategory.OST_Floors).WhereElementIsNotElementType())

plans = [v for v in DB.FilteredElementCollector(doc).OfClass(DB.ViewPlan)
         if not v.IsTemplate and v.ViewType == DB.ViewType.FloorPlan]
out = []
for i, lv in enumerate(levels):
    nxt = levels[i + 1].Elevation if i + 1 < len(levels) else lv.Elevation + 3.4 / FT
    L = {'id': lv.Name, 'name': lv.Name, 'elevation': r3(lv.Elevation),
         'height': r3(nxt - lv.Elevation), 'rooms': [], 'slabs': [], 'walls': [], 'furniture': []}

    for rm in all_rooms:
        if rm.LevelId != lv.Id or rm.Area <= 0:
            continue
        loops = rm.GetBoundarySegments(opts)
        if not loops:
            continue
        poly = loop_poly([s.GetCurve() for s in loops[0]])
        name = rm.get_Parameter(DB.BuiltInParameter.ROOM_NAME).AsString() or ''
        given = explicit_type(rm)
        L['rooms'].append({'id': str(eid(rm)), 'name': name, 'type': given or room_type(name), 'typeSource': 'revit' if given else 'name',
                           'area': round(rm.Area * FT * FT, 2), 'poly': poly})

    for fl in all_floors:
        if fl.LevelId != lv.Id:
            continue
        try:
            refs = DB.HostObjectUtils.GetTopFaces(fl)
        except Exception:
            continue
        zr = zrange(fl, lv)
        for ref in refs:
            face = fl.GetGeometryObjectFromReference(ref)
            loops = [loop_poly(list(cl)) for cl in face.GetEdgesAsCurveLoops()]
            loops = [p for p in loops if len(p) > 2]
            if loops and zr:
                outer = max(loops, key=poly_area)
                if poly_area(outer) > 1:
                    L['slabs'].append({'poly': outer, 'top': round(zr[0] + zr[1], 3), 'd': zr[1]})

    for w in all_walls:
        if w.LevelId != lv.Id or not isinstance(w.Location, DB.LocationCurve):
            continue
        c = w.Location.Curve
        if not isinstance(c, DB.Line):
            continue  # curved walls: not supported in the viewer yet
        a, b = c.GetEndPoint(0), c.GetEndPoint(1)
        zr = zrange(w, lv)
        rec = {'a': [r3(a.X), r3(a.Y)], 'b': [r3(b.X), r3(b.Y)], 't': r3(w.Width), 'openings': []}
        if zr:
            rec['base'], rec['h'] = zr
        if is_curtain(w):
            rec['glass'] = True
            L['walls'].append(rec)
            continue
        dirv = (b - a).Normalize()
        for iid in w.FindInserts(True, False, True, False):
            ins = doc.GetElement(iid)
            if isinstance(ins, DB.Wall) and is_curtain(ins) and isinstance(ins.Location, DB.LocationCurve):
                ic = ins.Location.Curve
                mid = (ic.GetEndPoint(0) + ic.GetEndPoint(1)) / 2.0
                izr = zrange(ins, lv)
                if not izr:
                    continue
                rec['openings'].append({'at': r3((mid - a).DotProduct(dirv)), 'w': r3(ic.Length),
                                        'type': 'window', 'sill': izr[0], 'h': izr[1]})
                continue
            if not isinstance(ins, DB.FamilyInstance) or not isinstance(ins.Location, DB.LocationPoint):
                continue
            cat = ins.Category.Id
            kind = 'door' if cat == DOORS else 'window' if cat == WINDOWS else None
            if not kind:
                continue
            wd = size(ins, ('DOOR_WIDTH', 'WINDOW_WIDTH', 'FAMILY_WIDTH_PARAM', 'CASEWORK_WIDTH'))
            ht = size(ins, ('DOOR_HEIGHT', 'WINDOW_HEIGHT', 'FAMILY_HEIGHT_PARAM', 'GENERIC_HEIGHT'))
            o = {'at': r3((ins.Location.Point - a).DotProduct(dirv)), 'w': r3(wd or 3), 'type': kind, 'h': r3(ht or 7)}
            if kind == 'window':
                o['sill'] = r3(bip(ins, 'INSTANCE_SILL_HEIGHT_PARAM') or 3)
            rec['openings'].append(o)
        L['walls'].append(rec)
    # Spaces drawn without a Revit room are often named with Text Notes on the plan
    # (MAJLIS, LIVING, TERRACE...): take them from the level's floor plan with the most notes.
    best = []
    for v in plans:
        if v.GenLevel is not None and v.GenLevel.Id == lv.Id:
            notes = list(DB.FilteredElementCollector(doc, v.Id).OfClass(DB.TextNote))
            if len(notes) > len(best):
                best = notes
    L['notes'] = [{'text': ' '.join(t.Text.replace(u'\x0b', ' ').split()), 'x': r3(t.Coord.X), 'y': r3(t.Coord.Y)}
                  for t in best if t.Text.strip()]
    if L['rooms'] or L['walls'] or L['slabs']:
        out.append(L)

# Perspective 3D views (Revit cameras) become ready-made scenes in the viewer: eye position and
# look direction in metres. Model coordinates match the rooms and slabs above.
# Furniture the viewer re-dresses as realistic pieces in the same layout: sofas and armchairs,
# beds, tables and chairs. Each instance: names, insertion point and its X axis in plan (the
# viewer reads the actual shape from the instance's own exported geometry).
FURNITURE_CATEGORIES = set(int(c) for c in (DB.BuiltInCategory.OST_Furniture,
                                           DB.BuiltInCategory.OST_FurnitureSystems,
                                           DB.BuiltInCategory.OST_GenericModel, DB.BuiltInCategory.OST_Casework))
FURNITURE_NAMES = [
    ('desk', r'\b(?:desk|scrivania|bureau|(?:dressing|vanity|study|office) table)s?\b|مكتب|تسريحة'),
    ('plant', r'\b(?:potted plant|plant|foliage|ficus|olive tree|bamboo plant)s?\b|نبات|شجرة|زرع'),
    ('tv', r'\b(?:entertainment unit|entertainment center|entertainment centre|tv unit|tv stand)\b|وحدة\s*(?:التلفزيون|تلفزيون)'),
    ('seat', r'\b(?:sofa|couch|divano|poltrona|armchair|sectional|blocks corner)s?\b|كنب|أريكة|اريكة'),
    ('bed', r'\b(?:bed|letto)s?\b|سرير'),
    ('dining', r'\b(?:dining table|dining set|tavolo da pranzo|\d+ chairs?|table\b.*\b\d+ seats?)\b|(?:طاولة|ترابيزة)\s*(?:طعام|سفرة)'),
    ('chair', r'\b(?:chair|sedia|katakana|bar stool|barstool)s?\b|كرسي|كراسي'),
    ('table', r'\b(?:table|tavolo|tavolino|coffee table|nightstand)s?\b|طاولة|ترابيزة|كومود'),
]
FURNITURE_NAMES = [(kind, re.compile(pattern, re.I | re.U)) for kind, pattern in FURNITURE_NAMES]
FURNITURE_KEEP = re.compile(r'\b(?:chair rail|chair lift|bed frame component|flower bed|plant room|table lamp|tablecloth|vase|planter|(?:table|tv|bed|chair) (?:cover|mount|bracket)|bamboo (?:floor|panel|screen)|bunk bed|loft bed|sofa bed)\b', re.I)
FURNITURE_KINDS = set(kind for kind, pattern in FURNITURE_NAMES)


def furniture_kind(fi, name):
    # Optional firm-standard field for families whose names are narrowly abbreviated.
    for source in (fi, fi.Symbol):
        for param in source.GetParameters('NITAQ_ShowcaseKind'):
            value = (param.AsString() or '').strip().lower() if param.StorageType == DB.StorageType.String else ''
            if value == 'original' or value in FURNITURE_KINDS:
                return value
    words = re.sub(r'[_-]+', ' ', name)
    if FURNITURE_KEEP.search(words):
        return 'original'
    if re.search(r'\bbed\s*(?:side|side table)\b', words, re.I):
        return 'table'
    return next((kind for kind, pattern in FURNITURE_NAMES if pattern.search(words)), 'original')


furniture = []
for fi in DB.FilteredElementCollector(doc).OfClass(DB.FamilyInstance):
    if (not fi.Category or not fi.Symbol or eid(fi.Category) not in FURNITURE_CATEGORIES
            or not isinstance(fi.Location, DB.LocationPoint)):
        continue
    name = u'%s %s' % (fi.Symbol.FamilyName, fi.Name)
    kind = furniture_kind(fi, name)
    if kind == 'original' or (eid(fi.Category) == int(DB.BuiltInCategory.OST_Casework) and kind != 'desk'):
        continue
    t = fi.GetTotalTransform()
    pt = fi.Location.Point
    bb = fi.get_BoundingBox(None)
    furniture.append({'id': eid(fi), 'name': name[:120], 'kind': kind,
                      'p': [r3(pt.X), r3(pt.Y), r3(pt.Z)], 'ax': [round(t.BasisX.X, 4), round(t.BasisX.Y, 4)],
                      'bb': [r3(bb.Min.X), r3(bb.Min.Y), r3(bb.Min.Z), r3(bb.Max.X), r3(bb.Max.Y), r3(bb.Max.Z)] if bb else None})
views = []
for v in DB.FilteredElementCollector(doc).OfClass(DB.View3D):
    if v.IsTemplate or not v.IsPerspective:
        continue
    o = v.GetOrientation()
    e, d = o.EyePosition, o.ForwardDirection
    views.append({'name': v.Name, 'eye': [r3(e.X), r3(e.Y), r3(e.Z)],
                  'dir': [round(d.X, 3), round(d.Y, 3), round(d.Z, 3)]})
views.sort(key=lambda x: x['name'])
pi = doc.ProjectInformation
result = {'project': {'name': pi.Name or doc.Title, 'ref': pi.Number or '', 'location': pi.Address or ''},
          'levels': out, 'views': views, 'furniture': furniture,
          'unplacedRooms': [r.get_Parameter(DB.BuiltInParameter.ROOM_NAME).AsString() for r in all_rooms if r.Area <= 0]}
