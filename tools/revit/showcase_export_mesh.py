# -*- coding: utf-8 -*-
# NITAQ Showcase — export the real Revit geometry of every model element visible in a
# 3D view (walls, floors, stairs, railings, curtain walls, doors, furniture, fixtures...)
# as triangle meshes grouped by material colour, so the web viewer looks like Revit.
# Read-only: run through the pyRevit agent (run_query) with inputs {"out": "<file.json>"}.
# Coordinates are written in millimetres, already in viewer axes: (x, z, -y).
from pyrevit.api import DB
from System.Collections.Generic import List
from Autodesk.Revit.DB import Visual
import io
import math
import os
import re
import json

FT_MM = 304.8
OUT = inputs['out']
furniture_kinds = inputs.get('furnitureKinds')
visible_furniture = []

# The model as a whole: the active 3D view when it is an ordinary (not camera) one, else the
# default {3D} view, else any non-perspective 3D view. Camera views would crop the model.
view = doc.ActiveView
if not isinstance(view, DB.View3D) or view.IsTemplate or view.IsPerspective:
    views3d = [v for v in DB.FilteredElementCollector(doc).OfClass(DB.View3D) if not v.IsTemplate and not v.IsPerspective]
    whole = [v for v in views3d if not v.IsSectionBoxActive]  # a view cut by a section box shows part of the house
    views3d = whole or views3d
    if not views3d:
        raise Exception(u'مفيش 3D View عادي في الموديل. افتح الـ 3D View الافتراضي (البيت الصغير فوق في Revit) وجرّب تاني.')
    # the default view is "{3D}", or "{3D - user name}" in a workshared model
    view = ([v for v in views3d if v.Name == '{3D}'] or [v for v in views3d if v.Name.startswith('{3D')] or views3d)[0]


# A working view often hides categories to stay light (villa 4006, "3D - WORK FAST": the furniture, the bathrooms
# and the joinery were hidden, and the showcase came out empty). What counts is what the model holds: when the
# view hides some of it, the {3D} view, or the one hiding least, is read instead, and the engineer is told.
MUST = [(getattr(DB.BuiltInCategory, b), ar) for b, ar in (
    ('OST_Walls', u'الحوائط'), ('OST_Floors', u'الأرضيات'), ('OST_Roofs', u'الأسقف'), ('OST_Doors', u'الأبواب'),
    ('OST_Windows', u'الشبابيك'), ('OST_CurtainWallPanels', u'زجاج الواجهات'), ('OST_CurtainWallMullions', u'قطاعات الواجهات'),
    ('OST_Stairs', u'السلالم'), ('OST_StairsRailing', u'الدرابزين'), ('OST_Furniture', u'الفرش'), ('OST_FurnitureSystems', u'أنظمة الفرش'),
    ('OST_PlumbingFixtures', u'الأدوات الصحية'), ('OST_Casework', u'الدواليب والمطبخ')) if hasattr(DB.BuiltInCategory, b)]


def hidden_in(v):
    return [ar for bic, ar in MUST if v.GetCategoryHidden(DB.ElementId(bic))
            and DB.FilteredElementCollector(doc).OfCategory(bic).WhereElementIsNotElementType().GetElementCount()]


view_from, view_hid = view.Name, hidden_in(view)
if view_hid:
    ranked = sorted([(len(hidden_in(v)), 0 if v.Name == '{3D}' else 1 if v.Name.startswith('{3D') else 2, v.Name, v)
                     for v in DB.FilteredElementCollector(doc).OfClass(DB.View3D)
                     if not v.IsTemplate and not v.IsPerspective and not v.IsSectionBoxActive], key=lambda q: q[:3])
    if ranked and ranked[0][0] < len(view_hid):
        view = ranked[0][3]
still_hidden = hidden_in(view)


# Categories are read by their fixed Revit number, never by their name: the names follow Revit's
# language and change between versions (Topography became Toposolid in 2024).
def cat_ids(pairs):
    out = {}
    for bic, label in pairs:
        if hasattr(DB.BuiltInCategory, bic):
            out[int(getattr(DB.BuiltInCategory, bic))] = label
    return out


CATS = cat_ids([
    ('OST_Walls', 'Walls'), ('OST_Floors', 'Floors'), ('OST_Roofs', 'Roofs'), ('OST_Ceilings', 'Ceilings'),
    ('OST_Doors', 'Doors'), ('OST_Planting', 'Planting'), ('OST_Furniture', 'Furniture'),
    ('OST_FurnitureSystems', 'Furniture Systems'), ('OST_PlumbingFixtures', 'Plumbing Fixtures'),
    ('OST_Casework', 'Casework'), ('OST_SpecialityEquipment', 'Specialty Equipment'), ('OST_Parking', 'Parking'),
    ('OST_Entourage', 'Entourage'), ('OST_LightingFixtures', 'Lighting Fixtures'),
    ('OST_ElectricalFixtures', 'Electrical Fixtures'), ('OST_GenericModel', 'Generic Models'),
    ('OST_Cameras', 'Cameras'), ('OST_Lines', 'Lines'), ('OST_CurtainGrids', 'Curtain Wall Grids'),
    ('OST_Rooms', 'Rooms'), ('OST_Areas', 'Areas'), ('OST_HVAC_Zones', 'HVAC Zones'), ('OST_MEPSpaces', 'Spaces'),
    ('OST_Topography', 'Topography'), ('OST_Toposolid', 'Toposolid')])


def cat_name(c):
    return CATS.get(eid(c.Id), c.Name)


SKIP = set(['Cameras', 'Lines', 'Curtain Wall Grids', 'Rooms', 'Areas', 'HVAC Zones', 'Spaces'])
FURN = set(['Furniture', 'Furniture Systems', 'Plumbing Fixtures', 'Casework', 'Specialty Equipment',
            'Parking', 'Planting', 'Entourage', 'Lighting Fixtures', 'Electrical Fixtures',
            'Generic Models'])  # loose decor (rugs, plants) in villa models
FURN_IDS = set(int(c) for c in (DB.BuiltInCategory.OST_Furniture, DB.BuiltInCategory.OST_FurnitureSystems,
                               DB.BuiltInCategory.OST_GenericModel))

opts = DB.Options()
opts.DetailLevel = DB.ViewDetailLevel.Medium
opts.IncludeNonVisibleObjects = False

DEFAULT = ((214, 210, 202), 0, '')
REDRESS = re.compile(r'sofa|couch|divano|poltrona|armchair|chair|sedia|bed|letto|table|tavolo|desk|scrivania|bureau|blocks_corner|entertainment|tv unit|plant|vase|foliage|bamboo|ficus|olive', re.I)
mats = {}


def eid(i):
    return int(i.IntegerValue if hasattr(i, 'IntegerValue') else i.Value)  # Revit 2026: Value is Int64, which json cannot write


# Render appearance of each material (what Revit's realistic view and renderer use):
# diffuse colour, texture image with its real-world size, glossiness and metal flag.
# Textures are looked up in the Autodesk material library (lowest resolution set first,
# to keep the web page light), then next to the project file.
looks = {}
LIB = [os.path.join(os.environ.get('CommonProgramFiles', r'C:\Program Files\Common Files'), 'Autodesk Shared', 'Materials', 'Textures'),
       os.path.join(os.environ.get('CommonProgramFiles(x86)', r'C:\Program Files (x86)\Common Files'), 'Autodesk Shared', 'Materials', 'Textures')]
TO_M = {'inches': 0.0254, 'feet': 0.3048, 'millimeters': 0.001, 'centimeters': 0.01, 'meters': 1.0}


def js(v):
    # JSON written here: IronPython's own encoder fails on non-ASCII .NET strings (Cyrillic, Italian or
    # Arabic material names), so every such letter goes out as \\uXXXX and the names arrive whole
    if v is None:
        return u'null'
    if v is True or v is False:
        return u'true' if v else u'false'
    if isinstance(v, dict):
        return u'{%s}' % u','.join([js(k if isinstance(k, type(u'')) else str(k)) + u':' + js(x) for k, x in v.items()])
    if isinstance(v, (list, tuple)):
        return u'[%s]' % u','.join([js(x) for x in v])
    if isinstance(v, (str, type(u''))):
        return u'"%s"' % u''.join([ch if 31 < ord(ch) < 127 and ch not in u'"\\' else u'\\u%04x' % ord(ch) if ord(ch) < 65536
                                   else u'\\u%04x\\u%04x' % (0xD7C0 + (ord(ch) >> 10), 0xDC00 + (ord(ch) & 1023)) for ch in v])
    return u'%s' % json.dumps(v)


def find_texture(value):
    for cand in [v.strip() for v in value.split('|') if v.strip()]:
        cand = cand.replace('/', os.sep).replace('\\', os.sep)
        tries = [cand] if os.path.isabs(cand) else \
            [os.path.join(b, cand) for b in LIB] + [os.path.join(os.path.dirname(doc.PathName or ''), cand)]
        for t in tries:
            if os.path.isfile(t):
                return t
    return None


def distance_m(prop):
    try:
        unit = prop.GetUnitTypeId().TypeId
    except Exception:
        unit = 'inches'
    for k, f in TO_M.items():
        if k in unit:
            return float(prop.Value) * f
    return float(prop.Value) * 0.0254


NQ = re.compile(r'^\s*nq[\s_-]', re.I)  # the materials whose image the presentation shows (showcase_images.mjs)
library = None


def library_asset(name):
    # a material straight from Autodesk's library, never edited, holds only the asset's name: its content is read there
    global library
    if library is None:
        library = {}
        try:
            for x in doc.Application.GetAssets(Visual.AssetType.Appearance):
                library[x.Name] = x
        except Exception:
            pass
    return library.get(name)


def first_image(a):
    # the colour image, wherever the material's own schema keeps it: ceramic_color, stone_color, hardwood_color,
    # opaque_albedo... ("generic_diffuse" exists only in the Generic schema)
    for i in range(a.Size):
        try:
            p = a.get_Item(i) if hasattr(a, 'get_Item') else a[i]
            if not re.search(r'(?:_color|_albedo|_diffuse)$', p.Name) or p.NumberOfConnectedProperties == 0:
                continue
            for j in range(p.NumberOfConnectedProperties):
                bmp = p.GetConnectedProperty(j)
                path = bmp.FindByName('unifiedbitmap_Bitmap') if hasattr(bmp, 'FindByName') else None
                if path is not None and path.Value:
                    return bmp
        except Exception:
            continue
    return None


def appearance(m, src):
    # cls/schema let the viewer give untextured materials a fitting surface (wood, fabric...). The name and
    # class always go out, also when Revit gives no appearance (villa 4006: 301 of its materials).
    look = {'name': m.Name or '', 'cls': m.MaterialClass or '', 'schema': ''}
    try:
        ae = src.GetElement(m.AppearanceAssetId) if eid(m.AppearanceAssetId) > 0 else None
        a = ae.GetRenderingAsset() if ae is not None else None
        if a is not None and a.Size == 0 and NQ.search(look['name']):
            a = library_asset(a.Name) or a
        if a is None or a.Size == 0:
            return look
        look['schema'] = a.Name or ''
        read_asset(look, a)
    except Exception:
        stats['looksPartly'] = stats.get('looksPartly', 0) + 1
    return look


def read_asset(look, a):
    colour = a.FindByName('generic_diffuse')  # other schemas keep the material's shading colour
    if colour is not None:
        try:
            c = colour.GetValueAsColor()
            look['rgb'] = [int(c.Red), int(c.Green), int(c.Blue)]
        except Exception:
            pass
    bmp = first_image(a)
    if bmp is not None:
        value = u'%s' % bmp.FindByName('unifiedbitmap_Bitmap').Value
        tex = find_texture(value)
        if tex:
            look['tex'] = tex
            sx, sy = bmp.FindByName('texture_RealWorldScaleX'), bmp.FindByName('texture_RealWorldScaleY')
            look['sx'] = round(distance_m(sx), 4) if sx is not None else 0.3
            look['sy'] = round(distance_m(sy), 4) if sy is not None else look['sx']
        elif NQ.search(look['name']):
            lost_images.append(look['name'])
    g = a.FindByName('generic_glossiness')
    if g is not None:
        try:
            look['gloss'] = round(float(g.Value), 3)
        except Exception:
            pass
    mt = a.FindByName('generic_is_metal')
    if mt is not None:
        try:
            look['metal'] = bool(mt.Value)
        except Exception:
            pass


link_doc = None  # while a linked model is walked: its materials are its own
link_key = ''


def material(mid, fallback):
    k = '%s%d' % (link_key, eid(mid))
    if k in mats:
        return mats[k]
    src = link_doc or doc
    m = src.GetElement(mid) if eid(mid) > 0 else None
    if not isinstance(m, DB.Material):
        # no material on this face: the colour of its own category. Not remembered: kept once, every face without
        # a material in the whole model took the colour of the first one met
        return (fallback[0], fallback[1], '')
    c = m.Color
    key = 'm%s' % k
    looks[key] = appearance(m, src)
    r = mats[k] = ((c.Red, c.Green, c.Blue) if c.IsValid else fallback[0], m.Transparency, key)
    return r


buckets = {}
stats = {'elements': 0, 'tris': 0, 'byCategory': {}}
lost_images, failed = [], []


def bucket(grp, m):
    key = '%s|%d,%d,%d|%d|%s' % (grp, m[0][0], m[0][1], m[0][2], m[1], m[2] if len(m) > 2 else '')
    b = buckets.get(key)
    if b is None:
        b = buckets[key] = {'p': [], 'i': []}
    if touched is not None and key not in touched:
        touched[key] = (len(b['p']), len(b['i']))
    return b


CLUSTER = None  # a grid in mm: the next instances of a type already found heavy are merged as they come in
clusters = {}


def add_mesh_merged(b, mesh):
    p, ii = b['p'], b['i']
    cells = clusters.setdefault(id(b), {})
    c, verts, here = CLUSTER, mesh.Vertices, []
    for k in range(verts.Count):
        v = verts[k]
        x, y, z = int(round(v.X * FT_MM)), int(round(v.Z * FT_MM)), int(round(-v.Y * FT_MM))
        key = (x // c, y // c, z // c)
        r = cells.get(key)
        if r is None:
            r = cells[key] = len(p) // 3
            p.append(x); p.append(y); p.append(z)
        here.append(r)
    n = 0
    for t in range(mesh.NumTriangles):
        tr = mesh.get_Triangle(t)
        a, b2, c2 = here[int(tr.get_Index(0))], here[int(tr.get_Index(1))], here[int(tr.get_Index(2))]
        if a != b2 and b2 != c2 and a != c2:
            ii.append(a); ii.append(b2); ii.append(c2); n += 1
    return n


def add_mesh(b, mesh):
    if CLUSTER:
        return add_mesh_merged(b, mesh)
    p, ii = b['p'], b['i']
    base = len(p) // 3
    verts = mesh.Vertices
    for k in range(verts.Count):
        v = verts[k]
        p.append(int(round(v.X * FT_MM)))
        p.append(int(round(v.Z * FT_MM)))
        p.append(int(round(-v.Y * FT_MM)))
    n = mesh.NumTriangles
    for t in range(n):
        tr = mesh.get_Triangle(t)
        ii.append(base + int(tr.get_Index(0)))
        ii.append(base + int(tr.get_Index(1)))
        ii.append(base + int(tr.get_Index(2)))
    return n


# Heavy pieces (villa 4067, 2026-12-23: armchairs of 290k triangles and beds of 158k from furniture
# sites made 4.2 million, over the viewer's limit): a piece over PIECE_CAP is simplified where it was
# added, by merging its points on a grid (1 cm, then coarser until it fits), so its shape stays.
PIECE_CAP = 25000
heavy_cells = {}


touched = None  # while a furniture piece is walked: the buckets it adds to and where it started in each


def bucket_marks():
    global touched
    touched = {}
    return touched


def simplify_piece(marks, n):
    global touched
    touched = None
    if n <= PIECE_CAP:
        return n
    segs = [(buckets[k], p0, i0) for k, (p0, i0) in marks.items() if len(buckets[k]['i']) > i0]
    # merged triangles fall about as the square of the grid: start near the size that fits
    cell, total = min(300, max(10, int(12 * (float(n) / PIECE_CAP) ** 0.5))), n
    while total > PIECE_CAP and cell < 400:
        out, total, used = [], 0, cell
        for b, p0, i0 in segs:
            p, ii = b['p'], b['i']
            base, remap, cells, np_, ni = p0 // 3, {}, {}, [], []
            for t in range(i0, len(ii), 3):
                tri = []
                for v in ii[t:t + 3]:
                    r = remap.get(v)
                    if r is None:
                        x, y, z = p[v * 3], p[v * 3 + 1], p[v * 3 + 2]
                        key = (x // cell, y // cell, z // cell)
                        r = cells.get(key)
                        if r is None:
                            r = cells[key] = base + len(np_) // 3
                            np_.extend((x, y, z))
                        remap[v] = r
                    tri.append(r)
                if tri[0] != tri[1] and tri[1] != tri[2] and tri[0] != tri[2]:
                    ni.extend(tri)
            out.append((b, p0, i0, np_, ni))
            total += len(ni) // 3
        cell = int(cell * 1.4)
    for b, p0, i0, np_, ni in out:
        del b['p'][p0:]; b['p'].extend(np_)
        del b['i'][i0:]; b['i'].extend(ni)
    stats['simplified'] = stats.get('simplified', 0) + 1
    return total, used


# Heavy garden plants (villa 107, 2026-12-22: 91 "RD_Plant 2" at ~180k triangles each made a 557 MB
# file the build could not read). A Planting family heavier than PLANT_CAP goes out as a low-poly bush
# filling its own box, in its own leaf colour; light plants keep their real shape.
PLANT_CAP = 20000
heavy_types = {}


def plant_cost(geo, limit):
    n = 0
    for g in geo:
        if isinstance(g, DB.Mesh):
            n += g.NumTriangles
        elif isinstance(g, DB.Solid):
            for f in g.Faces:  # a few curved faces can hide 100k+ triangles: count them as walk() makes them
                try:
                    n += f.Triangulate(0.8).NumTriangles
                except Exception:
                    pass
                if n > limit:
                    break
        elif isinstance(g, DB.GeometryInstance):
            n += plant_cost(g.GetInstanceGeometry(), limit)
        if n > limit:
            break
    return n


def plant_colour(geo, fb):
    for g in geo:
        if isinstance(g, DB.GeometryInstance):
            c = plant_colour(g.GetInstanceGeometry(), None)
            if c:
                return c
        elif isinstance(g, DB.Mesh) or isinstance(g, DB.Solid):
            mid = g.MaterialElementId if isinstance(g, DB.Mesh) else (g.Faces.get_Item(0).MaterialElementId if g.Faces.Size else None)
            if mid is not None and eid(mid) > 0:
                m = material(mid, DEFAULT)
                r, gr, b = m[0]
                if gr >= r and gr >= b:  # a green: the leaves, not the trunk or the pot
                    return m
    return fb


def add_bush(b, bb):
    # an ellipsoid of 10 x 6 facets in the plant's box, its foot flattened on the ground
    p, ii = b['p'], b['i']
    base = len(p) // 3
    cx, cy = (bb.Min.X + bb.Max.X) / 2, (bb.Min.Y + bb.Max.Y) / 2
    rx, ry = (bb.Max.X - bb.Min.X) / 2 * 0.9, (bb.Max.Y - bb.Min.Y) / 2 * 0.9
    z0, rz = bb.Min.Z, (bb.Max.Z - bb.Min.Z) / 2
    seg, rings = 10, 6
    for r in range(rings + 1):
        a = math.pi * r / rings
        z = z0 + rz - math.cos(a) * rz
        k = math.sin(a) if r < rings else 0.0
        k = max(k, 0.35) if 0 < r < rings else k
        for s_ in range(seg):
            t = 2 * math.pi * s_ / seg
            x, y = cx + math.cos(t) * rx * k, cy + math.sin(t) * ry * k
            p.append(int(round(x * FT_MM))); p.append(int(round(z * FT_MM))); p.append(int(round(-y * FT_MM)))
    n = 0
    for r in range(rings):
        for s_ in range(seg):
            a0, a1 = base + r * seg + s_, base + r * seg + (s_ + 1) % seg
            b0, b1 = a0 + seg, a1 + seg
            ii.extend([a0, b0, a1, a1, b0, b1]); n += 2
    return n


# Finish surfaces: walls and slabs are split per face so the viewer can apply finish schemes.
#   wall = interior wall face, ext = outward face of an exterior wall (facade),
#   floor = top of a slab with a slab/roof above it (interior), pave = top with open sky above,
#   ceil = underside of a slab or roof; other faces stay 'arch'.
UP_RAY = None
try:
    if not view.IsPerspective:
        UP_RAY = DB.ReferenceIntersector(DB.ElementMulticategoryFilter(
            List[DB.BuiltInCategory]([DB.BuiltInCategory.OST_Floors, DB.BuiltInCategory.OST_Roofs])),
            DB.FindReferenceTarget.Face, view)
except Exception:
    UP_RAY = None


def face_normal(f):
    try:
        bb = f.GetBoundingBox()
        uv = DB.UV((bb.Min.U + bb.Max.U) / 2, (bb.Min.V + bb.Max.V) / 2)
        return f.ComputeNormal(uv), f.Evaluate(uv)
    except Exception:
        return None, None


def covered(f):
    # Interior when most of the face has a slab or roof above it (5 x 5 samples on the face).
    if UP_RAY is None:
        return True
    bb = f.GetBoundingBox()
    inside = under = 0
    for i in range(5):
        for j in range(5):
            uv = DB.UV(bb.Min.U + (bb.Max.U - bb.Min.U) * (i + 0.5) / 5, bb.Min.V + (bb.Max.V - bb.Min.V) * (j + 0.5) / 5)
            if not f.IsInside(uv):
                continue
            inside += 1
            hit = UP_RAY.FindNearest(f.Evaluate(uv) + DB.XYZ(0, 0, 0.1), DB.XYZ(0, 0, 1))
            if hit is not None and hit.Proximity * 0.3048 < 12:
                under += 1
    return inside == 0 or under * 2 >= inside


LAWN = re.compile(u'grass|lawn|turf|\u0646\u062c\u064a\u0644|\u0639\u0634\u0628', re.I)


def surface_kind(elem, cat):
    if cat == 'Walls' and isinstance(elem, DB.Wall) and elem.WallType.Kind != DB.WallKind.Curtain:
        exterior = elem.WallType.Function == DB.WallFunction.Exterior
        out = elem.Orientation
        def kind(f):
            n, _ = face_normal(f)
            if n is None or abs(n.Z) > 0.7:
                return 'ceil' if n is not None and n.Z < -0.7 else 'arch'
            return 'ext' if exterior and n.DotProduct(out) > 0.5 else 'wall'
        return kind
    if cat in ('Toposolid', 'Topography'):  # the ground itself: open air, never a room's floor
        def kind(f):
            n, _ = face_normal(f)
            return 'pave' if n is not None and n.Z > 0.5 else 'arch'
        return kind
    if cat in ('Floors', 'Roofs', 'Ceilings'):
        def kind(f):
            n, pt = face_normal(f)
            if n is None:
                return 'arch'
            if n.Z > 0.7:
                m = doc.GetElement(f.MaterialElementId)
                if m is not None and LAWN.search(m.Name):  # lawns are never an interior floor
                    return 'pave'
                return 'floor' if cat == 'Floors' and covered(f) else 'pave' if cat == 'Floors' else 'arch'
            return 'ceil' if n.Z < -0.7 else 'arch'
        return kind
    return None


def curved_edge(f):
    try:
        for loop in f.EdgeLoops:
            for e in loop:
                if not isinstance(e.AsCurve(), DB.Line):
                    return True
    except Exception:
        pass
    return False


def walk(geo, grp, fb, route=None, kind=None):
    n = 0
    for g in geo:
        if isinstance(g, DB.Solid):
            if g.Faces.Size == 0:
                continue
            gg = route(g) if route else grp
            if gg is None:
                continue
            for f in g.Faces:
                try:
                    # curved faces finer (round walls showed as strips), flat ones as before, except a flat
                    # face with a curved edge (the wall around an arch): its outline came out a coarse polygon
                    m = f.Triangulate(0.35 if isinstance(f, DB.PlanarFace) and not curved_edge(f) else 0.8)
                except Exception:
                    m = None
                if m is not None and m.NumTriangles:
                    fg = gg
                    if kind and gg == 'arch':
                        try:
                            fg = kind(f)
                        except Exception:
                            fg = 'arch'
                    n += add_mesh(bucket(fg, material(f.MaterialElementId, fb)), m)
        elif isinstance(g, DB.GeometryInstance):
            n += walk(g.GetInstanceGeometry(), grp, fb, route, kind)
        elif isinstance(g, DB.Mesh) and g.NumTriangles:
            n += add_mesh(bucket(grp, material(g.MaterialElementId, fb)), g)
    return n


# Doors: the leaf (Panel/Glass/Ironmongery solids) is exported apart from the frame, hinged where
# the door's plan swing arc is centred. The arc's closed end lies on the wall line, its open end
# shows which way the leaf swings, so no family convention has to be guessed.
LEAF = set(['panel', 'panels', 'door panel', 'leaf', 'door leaf', 'glass', 'ironmongery', 'hardware', 'handle', 'handles', 'door handle', 'knob', 'lock'])
HIDDEN = set(['clearance zone', 'clearance', 'mounting space', 'opening'])
plans = {}
for pv in DB.FilteredElementCollector(doc).OfClass(DB.ViewPlan):
    if not pv.IsTemplate and pv.ViewType == DB.ViewType.FloorPlan and pv.GenLevel is not None:
        plans.setdefault(eid(pv.GenLevel.Id), pv)
doors = []


def arcs(geo, out):
    for g in geo:
        if isinstance(g, DB.Arc) and g.Radius * 0.3048 > 0.3:
            out.append(g)
        elif isinstance(g, DB.GeometryInstance):
            arcs(g.GetInstanceGeometry(), out)
    return out


def hinges_of(d):
    # a door set in a curtain wall has no location point (villa 4006: its wooden entrance door was left out)
    # and may have no level either: any plan draws its swing, and its hinges stand on the wall line
    spot = isinstance(d.Location, DB.LocationPoint)
    pv = plans.get(eid(d.LevelId)) or (None if spot or not plans else list(plans.values())[0])
    if pv is None:
        return []
    o = DB.Options()
    o.View = pv
    geo = d.get_Geometry(o)
    if geo is None:
        return []
    f = d.FacingOrientation
    out = []
    for a in arcs(geo, []):
        c, e0, e1 = a.Center, a.GetEndPoint(0), a.GetEndPoint(1)
        p = d.Location.Point if spot else c
        closed, opened = (e0, e1) if abs((e0 - p).DotProduct(f)) < abs((e1 - p).DotProduct(f)) else (e1, e0)
        u, w = closed - c, opened - c
        sign = 1 if u.X * w.Y - u.Y * w.X > 0 else -1
        ang = min(a.Length / a.Radius, 1.75)
        out.append([round(c.X * 0.3048, 3), round(c.Y * 0.3048, 3), sign, round(ang, 3)])
    return out


def leaf_shaped(solid):  # a thin panel, not a frame bar: its second longest side is wide
    bb = solid.GetBoundingBox()
    q = bb.Max - bb.Min
    a = sorted([q.X * 0.3048, q.Y * 0.3048, q.Z * 0.3048])
    return a[0] < 0.15 and a[1] > 0.3 and a[2] > 1.5


def door_route(d, di, hinges):
    h, spot = d.HandOrientation, isinstance(d.Location, DB.LocationPoint)
    if spot:
        p = d.Location.Point
    elif hinges:  # in a curtain wall: the middle of its hinges
        p = DB.XYZ(sum(q[0] for q in hinges) / len(hinges) / 0.3048, sum(q[1] for q in hinges) / len(hinges) / 0.3048, 0)
    else:
        p = None
    def route(solid):
        gs = doc.GetElement(solid.GraphicsStyleId)
        sub = gs.GraphicsStyleCategory.Name.strip().lower() if gs is not None else ''
        if sub in HIDDEN:
            return None
        if not hinges or not (sub in LEAF or not spot and not sub and leaf_shaped(solid)):
            return 'door'
        if len(hinges) == 1:
            return 'leaf:%d:0' % di
        # double door: the leaf belongs to the hinge on its side of the door centre
        cen = solid.ComputeCentroid()
        side = (cen - p).DotProduct(h)
        best = min(range(len(hinges)), key=lambda i: abs(((hinges[i][0] / 0.3048 - p.X) * h.X + (hinges[i][1] / 0.3048 - p.Y) * h.Y) - side * 2))
        return 'leaf:%d:%d' % (di, best)
    return route


# A stair gives its flights and landings again as elements of their own: taken from the stair alone, or every
# tread is drawn twice in the same place (villa 4006: 96k triangles more, and the marble flickers).
STAIRS = set(eid(s.Id) for s in DB.FilteredElementCollector(doc, view.Id).OfCategory(DB.BuiltInCategory.OST_Stairs)
             .WhereElementIsNotElementType())


def part_of_stair(e):
    try:
        return isinstance(e, (DB.Architecture.StairsRun, DB.Architecture.StairsLanding)) and eid(e.GetStairs().Id) in STAIRS
    except Exception:
        return False


def add_element(e):
    global CLUSTER, clusters
    c = e.Category
    if c is None or c.CategoryType != DB.CategoryType.Model or cat_name(c) in SKIP or part_of_stair(e):
        return
    cat = cat_name(c)
    if isinstance(e, DB.ModelText):  # 3D notes for the team ("HIDDEN DOOR" in villa 4006), not part of the house
        return
    # The metadata export selects the same IDs for localized and office-specific families.
    element_id = eid(e.Id)
    kind = furniture_kinds.get(element_id) if furniture_kinds is not None else None
    # Plants with valid replacement bounds can avoid exporting heavy source foliage.
    if kind == 'plant':
        visible_furniture.append(element_id)
        return
    geo = e.get_Geometry(opts)
    if geo is None:
        return
    if cat == 'Planting' and isinstance(e, DB.FamilyInstance) and e.Symbol:
        tk = eid(e.Symbol.Id)
        if tk not in heavy_types:
            heavy_types[tk] = plant_cost(geo, PLANT_CAP) > PLANT_CAP
        bb = e.get_BoundingBox(None) if heavy_types[tk] else None
        if bb is not None:
            n = add_bush(bucket('furn', plant_colour(geo, ((92, 118, 70), 0, ''))), bb)
            stats['elements'] += 1
            stats['tris'] += n
            stats['byCategory'][cat] = stats['byCategory'].get(cat, 0) + n
            stats['bushes'] = stats.get('bushes', 0) + 1
            return
    fb = DEFAULT
    if c.Material is not None:
        fb = material(c.Material.Id, DEFAULT)
    # doors are their own group: the walk mode lets the visitor pass through them
    grp = 'furn' if cat in FURN or eid(c.Id) in FURN_IDS else 'door' if cat == 'Doors' else 'pave' if cat == 'Topography' else 'arch'
    # a Generic Model that is part of the building (villa 107, 2026-12-22: the entrance canopy, an in-place
    # Generic Model, went out with the furniture and hid with it): in-place, or hung 2.2 m or more above its
    # level, it is architecture, so it shows whatever the furniture button says
    if grp == 'furn' and not kind and cat == 'Generic Models' and isinstance(e, DB.FamilyInstance) and e.Symbol:
        try:
            lv = doc.GetElement(e.LevelId) if e.LevelId is not None else None
            bb = e.get_BoundingBox(None)
            high = lv is not None and bb is not None and (bb.Min.Z - lv.Elevation) * 0.3048 >= 2.2
            if e.Symbol.Family.IsInPlace or high:
                grp = 'arch'
        except Exception:
            pass
    # pieces the viewer re-dresses keep their own group, so it can read each one's shape and hide it
    category_id = eid(c.Id)
    if category_id == int(DB.BuiltInCategory.OST_PlumbingFixtures):
        grp = 'furn:%d:fixture' % element_id
    elif category_id == int(DB.BuiltInCategory.OST_Casework):
        grp = 'furn:%d:casework' % element_id
    elif category_id in (int(DB.BuiltInCategory.OST_SpecialityEquipment), int(DB.BuiltInCategory.OST_LightingFixtures)):
        grp = 'furn:%d:equipment' % element_id
    elif kind:
        grp = 'furn:%d' % element_id
    elif (furniture_kinds is None and grp == 'furn'
          and cat in ('Furniture', 'Furniture Systems', 'Generic Models')
          and isinstance(e, DB.FamilyInstance) and e.Symbol
          and isinstance(e.Location, DB.LocationPoint)):
        name = u'%s %s' % (e.Symbol.FamilyName, e.Name)
        if REDRESS.search(name):
            grp = 'furn:%d' % element_id
    route = None
    if cat == 'Doors':
        try:
            hs = hinges_of(e)
            route = door_route(e, len(doors), hs)
        except Exception:  # a door that cannot swing still stands in its place
            hs, route = [], None
        doors.append({'id': eid(e.Id), 'hinges': hs})
    sym = eid(e.Symbol.Id) if grp.startswith('furn') and isinstance(e, DB.FamilyInstance) and e.Symbol else None
    if sym is not None and sym in heavy_cells:  # the same heavy type again: merged as it is read
        CLUSTER, clusters = heavy_cells[sym], {}
        n = walk(geo, grp, fb, route, surface_kind(e, cat))
        CLUSTER = None
        stats['simplified'] = stats.get('simplified', 0) + 1
    else:
        marks = bucket_marks() if grp.startswith('furn') else None
        n = walk(geo, grp, fb, route, surface_kind(e, cat))
        if marks is not None:
            r = simplify_piece(marks, n)
            if isinstance(r, tuple):
                n = r[0]
                if sym is not None:
                    heavy_cells[sym] = r[1]
            else:
                n = r
    if n:
        if kind:
            visible_furniture.append(element_id)
        stats['elements'] += 1
        stats['tris'] += n
        stats['byCategory'][cat] = stats['byCategory'].get(cat, 0) + n


# A linked model (the site, the structure) comes in as it is, in its own materials: Revit gives it as one piece,
# so its walls and floors do not get the finishes of a room. The check before the upload tells the engineer.
def add_link(e):
    global link_doc, link_key
    ld = e.GetLinkDocument()
    if ld is None:
        return
    link_doc, link_key = ld, 'L%d_' % eid(e.Id)
    try:
        geo = e.get_Geometry(opts)
        n = walk(geo, 'arch', DEFAULT) if geo is not None else 0
    finally:
        link_doc, link_key = None, ''
    if n:
        stats['elements'] += 1
        stats['tris'] += n
        stats['byCategory']['RVT Links'] = stats['byCategory'].get('RVT Links', 0) + n


links = 0
for e in DB.FilteredElementCollector(doc, view.Id).WhereElementIsNotElementType():
    try:
        if isinstance(e, DB.RevitLinkInstance):
            links += 1
            add_link(e)
        else:
            add_element(e)
    except Exception as err:  # one bad element never stops the export: it is left out and counted
        touched, CLUSTER = None, None
        try:
            what = u'%s: %s' % (e.Category.Name, e.Name)
        except Exception:
            what = u''
        failed.append({'id': eid(e.Id), 'why': type(err).__name__, 'what': what})
if not stats['tris']:
    raise Exception(u'الـ 3D View "%s" فاضي: مفيش عناصر ظاهرة فيه. افتح 3D View فيه الفيلا كاملة وجرّب تاني.' % view.Name)

# Written by hand: json.dumps on millions of numbers is slow under IronPython.
f = io.open(OUT, 'w', encoding='utf-8')
info = {'viewFrom': view_from, 'viewHid': view_hid, 'stillHidden': still_hidden, 'sectionBox': bool(view.IsSectionBoxActive), 'links': links, 'failed': len(failed), 'failedNames': [q['what'] or str(q['id']) for q in failed[:5]], 'lostImages': sorted(set(lost_images))}
f.write(u'{"view":%s,"info":%s,"buckets":{' % (js(view.Name), js(info)))
for n, (k, b) in enumerate(buckets.items()):
    f.write(u'%s"%s":{"p":[%s],"i":[%s]}' % (u',' if n else u'', k, u','.join(map(str, b['p'])), u','.join(map(str, b['i']))))
f.write(u'},"doors":%s,"looks":%s,"fixtureCategories":true,"furnitureCategories":true' % (js(doors), js(looks)))
if furniture_kinds is not None:
    f.write(u',"visibleFurniture":%s' % js(visible_furniture))
f.write(u'}')
f.close()
stats['doors'] = len(doors)
stats['failed'] = failed[:20]
stats['hingedLeaves'] = sum(len(d['hinges']) for d in doors)
stats['looks'] = len(looks)
stats['textured'] = len([l for l in looks.values() if 'tex' in l])
stats['buckets'] = len(buckets)
result = stats
