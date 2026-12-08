# NITAQ Furniture Library: the approved sofa board (NQ-SOF-001..008) as GLB, LOD0 and LOD1.
# Python 3, standard library only. Original geometry generated here, so no licence questions.
#
#   public/showcase/furniture/index.json                 the library index
#   public/showcase/furniture/sofas/<CODE>/model.glb     LOD0 (desktop)
#   public/showcase/furniture/sofas/<CODE>/lod1.glb      LOD1 (phones)
#   public/showcase/furniture/sofas/<CODE>/metadata.json the item card
#   public/showcase/furniture/catalog.json               gains one entry per code (the viewer reads this)
#
# Every model: metres, origin on the floor at the centre of the rear edge, +Z forward, +Y up.
# Material slots are roles (upholstery, cushion, wood, metal, accent); the viewer dresses them
# from the item's finishes, and wood is always the house's honey oak (the user's choice).
from collections import defaultdict
from math import cos, sin, sqrt, pi, asin
from pathlib import Path
import json
import struct

ROOT = Path(__file__).resolve().parents[2] / 'public' / 'showcase' / 'furniture'
LOD = {0: dict(k=4, m=4, seg=32), 1: dict(k=2, m=2, seg=12)}
SMALL = dict(k=2, m=1)  # slats, rails, legs: little to round
MID = dict(k=3, m=2)    # many repeated soft parts (channels)


def linspace(a, b, n):
    return [a + (b - a) * i / (n - 1) for i in range(n)] if n > 1 else [a]


def rot(v, yaw, pitch):
    x, y, z = v
    c, s = cos(pitch), sin(pitch)
    y, z = c * y - s * z, s * y + c * z
    c, s = cos(yaw), sin(yaw)
    return (c * x + s * z, y, -s * x + c * z)


class Model:
    def __init__(self, lod):
        self.parts = defaultdict(lambda: ([], [], []))
        self.q = LOD[lod]

    def _axis_grid(self, h, r, small=False):
        g = SMALL if small is True or (small == 'mid' and self.q is LOD[1]) else MID if small == 'mid' else self.q
        k, m = g['k'], g['m']
        r = min(r, h)
        g = linspace(-h, -h + r, k) + linspace(-h + r, h - r, m + 2)[1:-1] + linspace(h - r, h, k)
        return sorted(set(round(v, 7) for v in g))

    def box(self, role, center, size, radius, yaw=0.0, pitch=0.0, puff=0.0, puff_faces=(1, 2), small=False):
        """Rounded box. puff bulges the listed faces (axis index: 1 = top/bottom, 2 = front/back) like a filled cushion."""
        pts, nrm, idx = self.parts[role]
        half = [s / 2 for s in size]
        r = min(radius, min(half) * 0.95)
        core = [h - r for h in half]
        grids = [self._axis_grid(h, r, small) for h in half]
        for axis in range(3):
            u, v = (axis + 1) % 3, (axis + 2) % 3
            for sign in (-1, 1):
                start = len(pts) // 3
                for y in grids[v]:
                    for x in grids[u]:
                        p = [0.0, 0.0, 0.0]
                        p[axis], p[u], p[v] = half[axis] * sign, x, y
                        inner = [max(-c, min(c, a)) for c, a in zip(core, p)]
                        n = [a - b for a, b in zip(p, inner)]
                        ln = sqrt(sum(t * t for t in n)) or 1.0
                        n = [t / ln for t in n]
                        q = [a + b * r for a, b in zip(inner, n)]
                        if puff and axis in puff_faces and core[u] > 0 and core[v] > 0:
                            au, av = inner[u] / core[u], inner[v] / core[v]
                            w = max(0.0, (1 - au * au) * (1 - av * av))
                            q[axis] += sign * puff * w
                            gu = -2 * puff * au / core[u] * (1 - av * av)
                            gv = -2 * puff * av / core[v] * (1 - au * au)
                            if abs(n[axis]) > 0.7:
                                n[u] -= gu * n[axis] * sign
                                n[v] -= gv * n[axis] * sign
                                ln = sqrt(sum(t * t for t in n)) or 1.0
                                n = [t / ln for t in n]
                        q = rot(q, yaw, pitch)
                        n = rot(n, yaw, pitch)
                        pts.extend((center[0] + q[0], center[1] + q[1], center[2] + q[2]))
                        nrm.extend(n)
                cols, rows = len(grids[u]), len(grids[v])
                for row in range(rows - 1):
                    for col in range(cols - 1):
                        a = start + row * cols + col
                        f = (a, a + 1, a + cols, a + 1, a + cols + 1, a + cols)
                        idx.extend(f if sign > 0 else (f[2], f[1], f[0], f[5], f[4], f[3]))

    def sweep(self, role, R, zc, phi, r0, r1, y0, y1, rc, sx=1.0, drop=0.0, drop_from=0.0, round_end=0.0):
        """A rounded-rectangle section (radius r0..r1 from the arc centre, height y0..y1, corner rc) swept
        along an arc of half-angle phi round the centre (0, zc): one continuous upholstered body.
        drop lowers the top towards both ends (sloping arms, starting at drop_from of the half-angle);
        round_end closes each end in a round nose that long along the arc instead of a flat cut."""
        pts, nrm, idx = self.parts[role]
        k = max(2, self.q['k'] + 1)
        prof = []  # (r, y, nr, ny) counter-clockwise from the inner bottom corner
        for (cr, cy, a0) in ((r1 - rc, y0 + rc, -pi / 2), (r1 - rc, y1 - rc, 0), (r0 + rc, y1 - rc, pi / 2), (r0 + rc, y0 + rc, pi)):
            for i in range(k + 1):
                a = a0 + (pi / 2) * i / k
                prof.append((cr + rc * cos(a), cy + rc * sin(a), cos(a), sin(a)))
        prof.append(prof[0])
        steps = self.q['seg']
        ts = [-phi + 2 * phi * j / steps for j in range(steps + 1)]
        de = min(round_end / max(R, 1e-6), phi * .45) if round_end else 0.0
        if de:  # extra rings inside each rounded end
            ke = max(3, self.q['k'] + 2)
            ends = [phi - de * (1 - sin(pi / 2 * i / ke)) for i in range(ke + 1)]
            ts = sorted(set([round(v, 9) for v in ts if abs(v) < phi - de] + [round(s * e, 9) for e in ends for s in (-1, 1)]))
        rm, ym = (r0 + r1) / 2, y0
        start = len(pts) // 3
        for t in ts:
            st, ct = sin(t), cos(t)
            u = abs(t) / phi
            lower = drop * max(0.0, (u - drop_from) / (1 - drop_from)) ** 1.6 if drop else 0.0
            f = 1.0
            if de and phi - abs(t) < de:  # a round nose in plan and in elevation
                e = (phi - abs(t)) / de
                f = sqrt(max(0.0, 1 - (1 - e) ** 2))
            for (r, y, nr, ny) in prof:
                rr = rm + (r - rm) * max(f, .02)
                yy = y0 + (y - y0) * (1 - lower / (y1 - y0))  # squeeze the section: the top comes down, nothing folds over
                yy = ym + (yy - ym) * (.55 + .45 * f) if f < 1 else yy
                nt = 0.0
                if f < 1:  # lean the normal along the arc on the rounded nose
                    nt = (1 - f) * (1 if t > 0 else -1)
                nx, nz = nr * st / sx + nt * ct, -nr * ct + nt * st; ln = sqrt(nx * nx + ny * ny + nz * nz) or 1.0
                pts.extend((rr * st * sx, yy, zc - rr * ct)); nrm.extend((nx / ln, ny / ln, nz / ln))
        P = len(prof)
        steps = len(ts) - 1
        for j in range(steps):
            for i in range(P - 1):
                a = start + j * P + i
                idx.extend((a, a + 1, a + P, a + 1, a + P + 1, a + P))
        for j, sg in ((0, -1), (steps, 1)):  # end caps (a point when the ends are rounded)
            t = ts[j]
            nx, nz = cos(t) * sg, sin(t) * sg
            c0 = len(pts) // 3
            base = start + j * P
            pts.extend(pts[3 * base:3 * base + 3]); nrm.extend((nx, 0, nz))
            for i in range(P):
                pts.extend(pts[3 * (base + i):3 * (base + i) + 3]); nrm.extend((nx, 0, nz))
            for i in range(P - 1):
                tri = (c0, c0 + 1 + i, c0 + 2 + i)
                idx.extend(tri if sg > 0 else (tri[0], tri[2], tri[1]))

    def cylinder(self, role, a, b, r0, r1=None, caps=True):
        """A (tapered) cylinder from point a to point b."""
        r1 = r0 if r1 is None else r1
        pts, nrm, idx = self.parts[role]
        ax = [b[i] - a[i] for i in range(3)]
        L = sqrt(sum(t * t for t in ax))
        d = [t / L for t in ax]
        ref = (0, 1, 0) if abs(d[1]) < 0.9 else (1, 0, 0)
        e1 = [d[1] * ref[2] - d[2] * ref[1], d[2] * ref[0] - d[0] * ref[2], d[0] * ref[1] - d[1] * ref[0]]
        l1 = sqrt(sum(t * t for t in e1)); e1 = [t / l1 for t in e1]
        e2 = [d[1] * e1[2] - d[2] * e1[1], d[2] * e1[0] - d[0] * e1[2], d[0] * e1[1] - d[1] * e1[0]]
        seg, slope = self.q['seg'], (r0 - r1) / L
        start = len(pts) // 3
        for i in range(seg + 1):
            t = 2 * pi * i / seg
            c, s = cos(t), sin(t)
            rad = [c * e1[k] + s * e2[k] for k in range(3)]
            nn = [rad[k] + slope * d[k] for k in range(3)]
            ln = sqrt(sum(x * x for x in nn)); nn = [x / ln for x in nn]
            for end, r in ((a, r0), (b, r1)):
                pts.extend(end[k] + rad[k] * r for k in range(3))
                nrm.extend(nn)
        for i in range(seg):
            p = start + 2 * i
            idx.extend((p, p + 2, p + 1, p + 1, p + 2, p + 3))
        if caps:
            for end, r, sg in ((a, r0, -1), (b, r1, 1)):
                c0 = len(pts) // 3
                pts.extend(end); nrm.extend(x * sg for x in d)
                for i in range(seg + 1):
                    t = 2 * pi * i / seg
                    pts.extend(end[k] + (cos(t) * e1[k] + sin(t) * e2[k]) * r for k in range(3))
                    nrm.extend(x * sg for x in d)
                for i in range(seg):
                    tri = (c0, c0 + 1 + i, c0 + 2 + i)
                    idx.extend(tri if sg > 0 else (tri[0], tri[2], tri[1]))

    def tube(self, role, path, r0, r1=None):
        """Cylinders along a polyline, tapering r0 -> r1, with a ball at every bend so the joints stay round."""
        r1 = r0 if r1 is None else r1
        n = len(path) - 1
        for i in range(n):
            ra, rb = r0 + (r1 - r0) * i / n, r0 + (r1 - r0) * (i + 1) / n
            self.cylinder(role, path[i], path[i + 1], ra, rb, caps=(i == 0 or i == n - 1))
            if 0 < i + 1 < n + 0 and i + 1 < n:
                self.box(role, path[i + 1], (2 * rb, 2 * rb, 2 * rb), rb, small=True)

    def write(self, path, finishes):
        data = bytearray()
        views, accessors, materials, primitives = [], [], [], []

        def accessor(values, component, dimension, bounds=False):
            fmt = {5123: 'H', 5125: 'I', 5126: 'f'}[component]
            block = struct.pack('<' + fmt * len(values), *values)
            views.append({'buffer': 0, 'byteOffset': len(data), 'byteLength': len(block),
                          'target': 34963 if component != 5126 else 34962})
            data.extend(block)
            data.extend(bytes(-len(data) % 4))
            entry = {'bufferView': len(views) - 1, 'componentType': component, 'count': len(values) // dimension,
                     'type': 'SCALAR' if dimension == 1 else 'VEC3'}
            if bounds:
                entry.update(min=[min(values[a::3]) for a in range(3)], max=[max(values[a::3]) for a in range(3)])
            accessors.append(entry)
            return len(accessors) - 1

        for role, (pts, nrm, idx) in self.parts.items():
            f = finishes[role]
            rgb = [int(f['color'][i:i + 2], 16) / 255 for i in (1, 3, 5)]
            materials.append({'name': role, 'pbrMetallicRoughness': {
                'baseColorFactor': [c ** 2.2 for c in rgb] + [1], 'metallicFactor': .6 if f['kind'] == 'metal' else 0,
                'roughnessFactor': f['rough']}})
            primitives.append({'material': len(materials) - 1,
                               'indices': accessor(idx, 5125 if len(pts) // 3 > 65535 else 5123, 1),
                               'attributes': {'POSITION': accessor(pts, 5126, 3, True), 'NORMAL': accessor(nrm, 5126, 3)}})
        doc = {'asset': {'version': '2.0', 'generator': 'NITAQ Furniture Library'},
               'scene': 0, 'scenes': [{'nodes': [0]}], 'nodes': [{'mesh': 0}],
               'meshes': [{'primitives': primitives}], 'materials': materials,
               'bufferViews': views, 'accessors': accessors, 'buffers': [{'byteLength': len(data)}]}
        head = json.dumps(doc, separators=(',', ':')).encode()
        head += b' ' * (-len(head) % 4)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(struct.pack('<4sII', b'glTF', 2, 28 + len(head) + len(data)) +
                         struct.pack('<I4s', len(head), b'JSON') + head + struct.pack('<I4s', len(data), b'BIN\x00') + data)
        return sum(len(p[2]) // 3 for p in self.parts.values())

    def bounds(self):
        xs, ys, zs = [], [], []
        for pts, _, _ in self.parts.values():
            xs += pts[0::3]; ys += pts[1::3]; zs += pts[2::3]
        return [min(xs), max(xs)], [min(ys), max(ys)], [min(zs), max(zs)]


def bez(a, b, c, d, n=8):
    """n+1 points on a cubic bezier a-b-c-d (control points of a sculpted rail)."""
    out = []
    for i in range(n + 1):
        u = i / n; v = 1 - u
        out.append(tuple(v ** 3 * a[k] + 3 * v * v * u * b[k] + 3 * v * u * u * c[k] + u ** 3 * d[k] for k in range(3)))
    return out


def loft(m, role, x, z, sections, k=4):
    """A solid through horizontal rounded rectangles [(y, half_w, half_d, corner)], bottom to top, capped:
    flared or waisted pedestals that a box cannot make."""
    pts, nrm, idx = m.parts[role]
    rings = []
    for (y, hw, hd, rc) in sections:
        rc = min(rc, hw * .98, hd * .98)
        ring = []
        for (cx, cz, a0) in ((hw - rc, hd - rc, 0), (-(hw - rc), hd - rc, pi / 2), (-(hw - rc), -(hd - rc), pi), (hw - rc, -(hd - rc), 1.5 * pi)):
            for i in range(k + 1):
                a = a0 + (pi / 2) * i / k
                ring.append((x + cx + rc * cos(a), y, z + cz + rc * sin(a), cos(a), sin(a)))
        ring.append(ring[0])
        rings.append(ring)
    P = len(rings[0])
    start = len(pts) // 3
    for j, ring in enumerate(rings):
        ya = rings[max(j - 1, 0)][0][1]; yb = rings[min(j + 1, len(rings) - 1)][0][1]
        for i, (px, py, pz, nx, nz) in enumerate(ring):
            pa, pb = rings[max(j - 1, 0)][i], rings[min(j + 1, len(rings) - 1)][i]
            dr = (pb[0] - pa[0]) * nx + (pb[2] - pa[2]) * nz          # the wall's outward lean -> tilt the normal down/up
            dy = (yb - ya) or 1.0
            ny = -dr / dy; ln = sqrt(nx * nx + nz * nz + ny * ny)
            pts.extend((px, py, pz)); nrm.extend((nx / ln, ny / ln, nz / ln))
    for j in range(len(rings) - 1):
        for i in range(P - 1):
            a = start + j * P + i
            idx.extend((a, a + P, a + 1, a + 1, a + P, a + P + 1))
    for j, sg in ((0, -1), (len(rings) - 1, 1)):
        c0 = len(pts) // 3
        ring = rings[j]
        pts.extend((x, ring[0][1], z)); nrm.extend((0, sg, 0))
        for (px, py, pz, _, _) in ring:
            pts.extend((px, py, pz)); nrm.extend((0, sg, 0))
        for i in range(P - 1):
            tri = (c0, c0 + 1 + i, c0 + 2 + i)
            idx.extend(tri if sg < 0 else (tri[0], tri[2], tri[1]))


# ---------------------------------------------------------------- the eight designs

def seat_row(m, role, x0, x1, n, y0, y1, z0, z1, r, puff, gap=0.012):
    w = (x1 - x0) / n
    for i in range(n):
        m.box(role, (x0 + w * (i + 0.5), (y0 + y1) / 2, (z0 + z1) / 2), (w - gap, y1 - y0, z1 - z0), r, puff=puff)


def back_row(m, role, x0, x1, n, y0, y1, zc, depth, r, puff, tilt=-0.12, gap=0.012):
    w = (x1 - x0) / n
    for i in range(n):
        m.box(role, (x0 + w * (i + 0.5), (y0 + y1) / 2, zc), (w - gap, y1 - y0, depth), r, pitch=tilt, puff=puff, puff_faces=(2,))


def sof001(m):  # low track-arm three-seater, linen on a recessed walnut plinth
    W, D = 2.80, 1.00
    m.box('wood', (0, .04, .50), (W - .16, .08, D - .16), .012, small=True)
    m.box('upholstery', (0, .22, .50), (W, .28, D), .04)
    for s in (-1, 1):
        m.box('upholstery', (s * (W / 2 - .09), .35, .50), (.18, .54, D), .05, puff=.006, puff_faces=(0,))
    m.box('upholstery', (0, .57, .09), (W - .36, .42, .18), .06)
    seat_row(m, 'cushion', -W / 2 + .18, W / 2 - .18, 3, .36, .50, .18, .985, .06, .03, gap=.006)
    back_row(m, 'cushion', -W / 2 + .18, W / 2 - .18, 3, .46, .84, .28, .2, .09, .04, gap=.006)   # loose, plump, above the frame
    return [W, D, .78], None


def sof002(m):  # curved sofa (board 01): one continuous boucle arc, a bench seat, and round rolled arms closing both ends
    R, Wt = 2.4, 2.6
    phi = .50
    zc = R
    m.box('wood', (0, .02, .66), (1.5, .04, .44), .01, small=True)                        # a shadow-gap plinth set well back
    m.sweep('upholstery', R, zc, phi, R - .30, R, .03, .76, .14, drop=.08, drop_from=.6)  # the back
    m.sweep('upholstery', R, zc, phi, R - .97, R - .22, .03, .43, .12)                    # one deep bench seat
    for s in (-1, 1):  # rolled arms the full depth of the seat, lower than the back, round all over
        t = s * phi
        rr = R - .50
        x, z = rr * sin(t), zc - rr * cos(t)
        m.box('upholstery', (x, .32, z), (.36, .62, 1.0), .17, yaw=-t, puff=.01, puff_faces=(0,))
    return None, None

def sof003(m):  # modular sectional, chaise on the right (+x), greige linen
    W, D, Dm, Wc = 3.20, 2.10, 1.00, 1.04
    xa, xc = -W / 2, W / 2 - Wc
    m.box('wood', ((xa + xc) / 2 + .02, .03, Dm / 2), (xc - xa - .1, .06, Dm - .12), .01)
    m.box('wood', (xc + Wc / 2, .03, D / 2), (Wc - .1, .06, D - .12), .01)
    m.box('upholstery', (xa + .11, .33, Dm / 2), (.22, .54, Dm), .07, puff=.008, puff_faces=(0,))
    mods = [(xa + .22, xa + .22 + (xc - xa - .22) / 2), (xa + .22 + (xc - xa - .22) / 2, xc)]
    for x0, x1 in mods:
        m.box('upholstery', ((x0 + x1) / 2, .22, Dm / 2), (x1 - x0 - .008, .32, Dm), .05)
        m.box('cushion', ((x0 + x1) / 2, .44, .58), (x1 - x0 - .03, .13, .80), .05, puff=.02)
    m.box('upholstery', (xc + Wc / 2, .22, D / 2), (Wc - .008, .32, D), .05)
    m.box('cushion', (xc + Wc / 2, .44, (.18 + D) / 2), (Wc - .03, .13, D - .2), .05, puff=.02)
    m.box('upholstery', (0 + .11, .56, .09), (W - .22, .40, .18), .06)
    back_row(m, 'cushion', xa + .22, W / 2, 3, .47, .78, .27, .18, .07, .025)
    return [W, D, .78], [Dm, Wc]


def sof004(m):  # exposed light oak frame, slatted sides, ivory linen cushions
    W, D = 2.40, .90
    for x in (-W / 2 + .04, W / 2 - .04):
        for z in (.04, D - .04):
            m.box('wood', (x, .31, z), (.05, .62, .05), .008, small=True)
        m.box('wood', (x, .62, D / 2), (.07, .035, D), .01)            # arm rail
        m.box('wood', (x, .20, D / 2), (.05, .04, D - .08), .006, small=True)       # low rail
        for k in range(9):                                               # slats
            m.box('wood', (x, .41, .10 + k * (D - .2) / 8), (.022, .40, .028), .004, small=True)
    for z in (.04, D - .04):
        m.box('wood', (0, .21, z), (W - .1, .07, .04), .008, small=True)            # seat rails
    m.box('wood', (0, .60, .04), (W - .1, .05, .04), .008, small=True)              # back rail
    m.box('upholstery', (0, .235, D / 2 + .02), (W - .12, .05, D - .12), .015)
    seat_row(m, 'cushion', -W / 2 + .08, W / 2 - .08, 3, .26, .43, .10, D - .02, .05, .022)
    back_row(m, 'cushion', -W / 2 + .08, W / 2 - .08, 3, .42, .76, .17, .18, .07, .028, tilt=-.16)
    return [W, D, .76], None


def sof005(m):  # deep low lounge (board 01): sand boucle, plump rounded arms lower than the back, pillow-soft cushions
    W, D = 2.60, 1.15
    m.box('upholstery', (0, .16, D / 2), (W - .06, .28, D - .04), .13)
    for s in (-1, 1):
        m.box('upholstery', (s * (W / 2 - .18), .29, D / 2), (.36, .56, D), .18, puff=.015, puff_faces=(0,))
    m.box('upholstery', (0, .33, .15), (W - .5, .30, .30), .14)
    seat_row(m, 'cushion', -W / 2 + .35, W / 2 - .35, 3, .27, .50, .40, D - .01, .11, .055, gap=.004)
    back_row(m, 'cushion', -W / 2 + .35, W / 2 - .35, 3, .36, .74, .28, .26, .13, .06, tilt=-.12, gap=.004)   # big pillows standing behind the seats
    return [W, D, .74], None

def sof006(m):  # tight back on slim tapered legs (board 01): cognac leather, arms sloping down to the front, bronze sabots
    W, D = 2.30, .90
    for x in (-W / 2 + .09, W / 2 - .09):
        for z in (.09, D - .09):
            m.cylinder('wood', (x, .03, z), (x, .21, z), .016, .024)
            m.cylinder('metal', (x, 0, z), (x, .03, z), .015, .016)
    m.box('upholstery', (0, .30, D / 2), (W, .18, D), .03)
    m.box('cushion', (0, .405, .51), (W - .26, .09, .74), .035, puff=.012)
    m.box('upholstery', (0, .58, .125), (W - .1, .44, .2), .07, pitch=-.05)
    for s in (-1, 1):  # each arm higher at the back, falling to the front
        m.box('upholstery', (s * (W / 2 - .065), .50, D / 2 + .005), (.13, .36, D - .09), .05, pitch=.16, puff=.006, puff_faces=(0,))
    return [W, D, .80], None

def sof007(m):  # channel-tufted sofa (board 01): vertical channels running round the back and curving into the arms, walnut plinth
    W, D = 2.40, .95
    m.box('wood', (0, .04, D / 2), (W - .12, .08, D - .12), .01)
    m.box('upholstery', (0, .21, D / 2), (W, .26, D), .05)
    m.box('cushion', (0, .39, .56), (W - .46, .12, .74), .04, puff=.014)
    rc, dep, cw, y0 = .32, .22, .15, .30
    xb, rr = W / 2 - rc, rc - dep / 2

    def channel(x, z, yaw, top):
        m.box('upholstery', (x, (y0 + top) / 2, z), (cw + .006, top - y0, dep), .05, yaw=yaw, small='mid')
    nb = max(2, round(2 * xb / cw))
    for i in range(nb):                                        # the straight back
        channel(-xb + 2 * xb * (i + .5) / nb, dep / 2, 0.0, .80)
    nc = 3
    for s in (-1, 1):
        for i in range(nc):                                    # round each back corner
            a = pi / 2 * (i + .5) / nc
            channel(s * (xb + rr * sin(a)), rc - rr * cos(a), -s * a, .80 - .14 * (i + .5) / nc)
        L = D - .04 - rc
        na = max(2, round(L / cw))
        for i in range(na):                                    # the arm, stepping down a little to the front
            channel(s * (W / 2 - dep / 2), rc + L * (i + .5) / na, pi / 2, .66 - .04 * (i + .5) / na)
    return [W, D, .82], None

def sof008(m):  # Gulf majlis run: low mattress with piping, upright back cushions, bolsters, brass inlay
    W, D = 3.60, .90
    m.box('wood', (0, .05, D / 2), (W, .10, D), .012)
    m.box('metal', (0, .062, D + .001), (W - .06, .012, .004), .002)
    m.box('upholstery', (0, .24, D / 2 + .01), (W - .02, .28, D - .04), .045, puff=.012)
    for y in (.105, .375):
        m.cylinder('accent', (-W / 2 + .03, y, D - .03), (W / 2 - .03, y, D - .03), .008)
    back_row(m, 'cushion', -W / 2 + .05, W / 2 - .05, 4, .38, .75, .14, .20, .07, .03, tilt=-.06)
    for s in (-1, 1):
        x = s * (W / 2 - .14)
        m.cylinder('cushion', (x, .49, .22), (x, .49, .82), .11)
        for z in (.22, .82):
            m.cylinder('metal', (x, .49, z - .005), (x, .49, z + .005), .112)
    return [W, D, .75], None


BOARD = [
    ('NQ-SOF-001', 'Low track-arm three-seater', 'Contemporary Luxury', sof001, 'NQ-FUR-001', ['living', 'majlis'], 430,
     {'upholstery': ('fabric', '#B3A38C', .95), 'cushion': ('fabric', '#BBAC96', .96), 'accent': ('fabric', '#E3DBCD', .96)}),
    ('NQ-SOF-002', 'Curved sofa', 'Contemporary Luxury', sof002, 'NQ-FUR-008', ['living'], 420,
     {'upholstery': ('boucle', '#E8E1D4', .98), 'cushion': ('boucle', '#ECE6DA', .98)}),
    ('NQ-SOF-003', 'Modular sectional with chaise', 'Contemporary Luxury', sof003, 'NQ-FUR-007', ['living'], 430,
     {'upholstery': ('fabric', '#A39584', .95), 'cushion': ('fabric', '#AC9F8E', .96)}),
    ('NQ-SOF-004', 'Exposed oak frame sofa', 'Warm Minimalism', sof004, None, ['living', 'bedroom'], 430,
     {'upholstery': ('fabric', '#D6CCBC', .96), 'cushion': ('fabric', '#DCD2C2', .96)}),
    ('NQ-SOF-005', 'Deep low lounge sofa', 'Warm Minimalism', sof005, None, ['living'], 430,
     {'upholstery': ('boucle', '#CDBDA3', .98), 'cushion': ('boucle', '#D3C4AB', .98)}),
    ('NQ-SOF-006', 'Tight-back sofa on slim legs', 'Modern Classic', sof006, None, ['living', 'office'], 450,
     {'upholstery': ('leather', '#C4884F', .45), 'cushion': ('leather', '#CC9056', .42), 'metal': ('metal', '#A9844F', .35)}),
    ('NQ-SOF-007', 'Channel-tufted sofa', 'Modern Classic', sof007, None, ['living', 'majlis'], 440,
     {'upholstery': ('fabric', '#C9BBA5', .95), 'cushion': ('fabric', '#CFC2AE', .95)}),
    ('NQ-SOF-008', 'Majlis seating run', 'Majlis', sof008, 'NQ-FUR-001', ['majlis'], 380,
     {'upholstery': ('fabric', '#C2B197', .95), 'cushion': ('fabric', '#C9B99F', .95), 'metal': ('metal', '#B08D57', .35),
      'accent': ('fabric', '#A8957A', .9)}),
]


# ---------------------------------------------------------------- chair board 02 (approved 2026-11-30)

def legs4(m, role, w, d, z0, y1, r_top, r_bot, inset=.04, splay=0.0, sabot=None, sabot_h=.025):
    for sx in (-1, 1):
        for sz in (z0 + inset, z0 + d - inset):
            xt, zt = sx * (w / 2 - inset), sz
            xb, zb = xt + sx * splay, zt + (splay if sz > z0 + d / 2 else -splay)
            m.cylinder(role, (xb, .006 if not sabot else sabot_h, zb), (xt, y1, zt), r_bot, r_top)  # a splayed leg's end cap tilts: lift it clear of the floor
            if sabot:
                # a tall sabot follows the leg's taper (board 02's dining chair: a 6.5 cm brass shoe)
                r_up = r_bot + (r_top - r_bot) * sabot_h / y1 if sabot_h > .03 else r_bot
                m.cylinder(sabot, (xb, 0, zb), (xb, sabot_h, zb), r_bot * 1.05, r_up * 1.05)


def chr001(m):  # lounge armchair (board 02): a round boucle barrel whose arms slope down to round ends, on a recessed walnut disc
    W, D, H = .85, .85, .78
    cz = D / 2
    disc(m, 'wood', cz, .30, 0, .05, .01)                                   # recessed round plinth
    disc(m, 'upholstery', cz, .405, .045, .36, .08)                         # round upholstered seat base
    m.sweep('upholstery', .425, cz, 2.25, .425 - .17, .425, .05, H, .09, drop=.2, drop_from=.2, round_end=.12)
    disc(m, 'cushion', cz + .05, .30, .33, .46, .06)                        # a round seat cushion inside it
    return [W, D, H]

def chr002(m):  # leather accent chair (board 02): a sculpted frame - front leg, arm and back leg in one sweeping line each side
    W, D, H = .80, .85, .80
    for sx in (-1, 1):
        x = sx * (W / 2 - .045)
        front = [(x + sx * .03, .006, D - .03), (x + sx * .01, .28, D - .08), (x, .52, D - .11)]
        arm = bez((x, .52, D - .11), (x, .58, D - .20), (x + sx * .012, .61, .30), (x, .60, .13), 10)   # nearly level, lifting a little
        back = [(x, .60, .13), (x + sx * .01, .34, .08), (x + sx * .03, .006, .02)]
        m.tube('wood', front + arm[1:] + back[1:], .021, .019)
        m.box('wood', (x - sx * .01, .29, D / 2), (.03, .045, D - .2), .012, small=True)   # side rail under the seat
    m.box('wood', (0, .29, D - .09), (W - .12, .05, .03), .012, small=True)
    m.box('wood', (0, .29, .08), (W - .12, .05, .03), .012, small=True)
    m.box('wood', (0, .50, .08), (W - .12, .04, .03), .012, small=True)                    # back rail the cushion leans on
    m.box('upholstery', (0, .325, D / 2 + .01), (W - .14, .05, D - .2), .02)                # deck
    m.box('cushion', (0, .41, D / 2 + .04), (W - .15, .15, D - .22), .05, puff=.02)
    m.box('upholstery', (0, .62, .17), (W - .16, .46, .15), .06, pitch=-.2, puff=.03, puff_faces=(2,))
    return [W, D, H]

def chr003(m):  # tub chair (board 02): one linen shell, high at the back and sloping to round arm ends, on splayed oak legs
    W, D, H = .76, .76, .74
    cz = D / 2
    legs4(m, 'wood', .56, .5, cz - .25, .20, .02, .012, inset=.03, splay=.05)
    disc(m, 'upholstery', cz + .01, .34, .19, .36, .06)                     # round seat base
    m.sweep('upholstery', .38, cz, 2.1, .38 - .1, .38, .19, H, .06, drop=.16, drop_from=.25, round_end=.1)
    disc(m, 'cushion', cz + .06, .27, .33, .44, .05)
    return [W, D, H]

def chr004(m):  # dining chair (board 02): a curved upholstered back wrapping into low arms, a deep cushion, tapered oak legs
    W, D, H = .52, .58, .82
    legs4(m, 'wood', .44, .46, .06, .43, .017, .011, inset=.03, splay=.015)
    m.box('cushion', (0, .435, .315), (.48, .11, .47), .035, puff=.012, puff_faces=(1,))   # one deep seat cushion
    m.sweep('upholstery', .26, .30, 1.75, .20, .26, .43, H, .035, drop=.18, drop_from=.35, round_end=.06)
    return [W, D, H]

def chr005(m):  # oak dining armchair (board 02): one round rail from front leg, round the back and down to the other front leg; woven paper-cord seat
    W, D, H = .60, .58, .79
    for sx in (-1, 1):
        m.cylinder('wood', (sx * .24, .006, .52), (sx * .225, .63, .50), .016, .02)     # front legs up into the arms
        m.cylinder('wood', (sx * .21, .006, .08), (sx * .20, .75, .17), .016, .02)      # back legs up into the crest
        m.box('wood', (sx * .215, .18, .30), (.03, .03, .40), .008, small=True)      # side stretchers
    m.box('wood', (0, .43, .30), (.46, .04, .44), .01, small=True)                  # seat frame
    m.box('accent', (0, .455, .30), (.42, .03, .40), .008)                          # woven cord
    A, r, zc = 1.1, .24, .30
    arc = [(r * sin(a), .72 + .05 * cos(a / A * pi / 2), zc - r * cos(a)) for a in linspace(-A, A, 17)]
    left = bez((-.225, .63, .50), (-.226, .68, .42), (-.22, .72, .30), arc[0], 6)
    right = bez(arc[-1], (.22, .72, .30), (.226, .68, .42), (.225, .63, .50), 6)
    m.tube('wood', left[:-1] + arc + right[1:], .017)                               # crest and arms in one line
    return [W, D, H]

def chr006(m):  # upholstered dining chair (board 02 image): a piped seat box, a raked back growing out of it, tapered legs with brass sabots
    W, D, H = .50, .60, .90
    legs4(m, 'wood', .44, .44, .07, .36, .019, .011, inset=.03, sabot='metal', sabot_h=.065)   # the legs come out from under the seat box; brass shoes as on the board
    m.box('upholstery', (0, .405, .32), (.48, .11, .48), .016, puff=.002)        # seat box with an 11 cm apron
    m.box('cushion', (0, .469, .325), (.466, .03, .466), .012, puff=.005, puff_faces=(1,))  # the seat's crowned top
    tilt, bw, bh, bd = .10, .45, .495, .055                                      # back: 6 degrees of rake, its foot inside the seat
    cy, cz = .40 + bh / 2, .095 - bh / 2 * sin(tilt)
    m.box('upholstery', (0, cy, cz), (bw, bh, bd), .02, pitch=-tilt, puff=.004, puff_faces=(2,))

    def on_back(x, ly, lz):  # a point on the back in its own frame -> chair frame
        return (x, cy + ly * cos(tilt) + lz * sin(tilt), cz - ly * sin(tilt) + lz * cos(tilt))
    r, top, foot, face = .0045, bh / 2 - .008, -bh / 2 + .075, bd / 2 - .002
    m.cylinder('accent', on_back(-bw / 2 + .008, top, face), on_back(bw / 2 - .008, top, face), r)   # piping along the back's edge
    for sx in (-1, 1):
        m.cylinder('accent', on_back(sx * (bw / 2 - .008), foot, face), on_back(sx * (bw / 2 - .008), top, face), r)
    y, x0, z0, z1 = .455, .234, .088, .552                                       # piping round the seat
    m.cylinder('accent', (-x0, y, z1), (x0, y, z1), r)
    for sx in (-1, 1):
        m.cylinder('accent', (sx * x0, y, z0 + .05), (sx * x0, y, z1), r)
    return [W, D, H]


def chr007(m):  # counter stool (board 02): a curved linen back wrapping into low arms, a deep seat, bronze frame and ring footrest
    W, D, H = .48, .50, .95
    legs4(m, 'metal', .42, .42, .04, .62, .011, .011, inset=.02, splay=.03)
    m.sweep('metal', .19, .25, pi, .182, .19, .27, .28, .004)                       # ring footrest
    m.box('metal', (0, .625, .25), (.40, .01, .40), .004, small=True)               # seat frame
    m.box('cushion', (0, .67, .26), (.44, .08, .42), .035, puff=.012, puff_faces=(1,))
    m.sweep('upholstery', .23, .25, 1.75, .18, .23, .68, H, .03, drop=.14, drop_from=.35, round_end=.05)
    return [W, D, H]

def chr008(m):  # desk chair: cognac leather, channelled high back, bronze five-star swivel base
    W, D, H = .62, .62, 1.0
    cz = D / 2
    for k in range(5):
        a = 2 * pi * k / 5
        x, z = .27 * sin(a), cz - .27 * cos(a)
        m.box('metal', (x / 2, .07, (z + cz) / 2), (.04, .03, .27), .01, yaw=-a, small=True)  # each arm runs out to its caster
        m.cylinder('metal', (x, .0, z), (x, .045, z), .022)
    m.cylinder('metal', (0, .07, cz), (0, .40, cz), .025, .022)
    m.box('cushion', (0, .45, cz + .02), (.52, .10, .50), .035, puff=.016)
    m.box('upholstery', (0, .78, .07), (.48, .44, .07), .035, pitch=-.06)          # the back panel
    for k in range(6):  # shallow stitched channels across its face
        m.box('upholstery', (0, .585 + k * .075, .114 - k * .0045), (.46, .07, .024), .01, pitch=-.06, puff=.006, puff_faces=(2,))
    for sx in (-1, 1):
        m.cylinder('metal', (sx * .26, .42, cz - .04), (sx * .27, .64, cz - .02), .01)
        m.box('upholstery', (sx * .27, .65, cz), (.06, .03, .26), .012)
    return [W, D, H]


CHAIRS = [
    ('NQ-CHR-001', 'Lounge armchair', 'Contemporary Luxury', chr001, 'NQ-FUR-003', ['living'], 420,
     {'upholstery': ('boucle', '#E8E1D4', .98), 'cushion': ('boucle', '#ECE6DA', .98)}),
    ('NQ-CHR-002', 'Leather accent chair', 'Modern Classic', chr002, 'NQ-FUR-009', ['living', 'office'], 420,
     {'upholstery': ('leather', '#C4884F', .45), 'cushion': ('leather', '#CC9056', .42)}),
    ('NQ-CHR-003', 'Tub chair', 'Warm Minimalism', chr003, None, ['bedroom', 'living'], 430,
     {'upholstery': ('fabric', '#C9BBA4', .96), 'cushion': ('fabric', '#CFC2AC', .96)}),
    ('NQ-CHR-004', 'Curved-back dining chair', 'Contemporary Luxury', chr004, 'NQ-FUR-016', ['dining'], 470,
     {'upholstery': ('fabric', '#CBBDA6', .96), 'cushion': ('fabric', '#D1C4AE', .96)}),
    ('NQ-CHR-005', 'Oak dining armchair', 'Warm Minimalism', chr005, 'NQ-FUR-017', ['dining'], 460,
     {'accent': ('fabric', '#B89A6E', .9)}),
    ('NQ-CHR-006', 'Upholstered dining chair', 'Modern Classic', chr006, None, ['dining'], 470,
     {'upholstery': ('fabric', '#CDBEA6', .95), 'cushion': ('fabric', '#D3C5AE', .95), 'accent': ('fabric', '#BFAE94', .9),
      'metal': ('metal', '#B08D57', .35)}),
    ('NQ-CHR-007', 'Counter stool', 'Contemporary Luxury', chr007, 'NQ-FUR-040', ['kitchen'], 650,
     {'upholstery': ('fabric', '#CDBFA8', .96), 'cushion': ('fabric', '#D3C6B0', .96), 'metal': ('metal', '#9C7A4A', .35)}),
    ('NQ-CHR-008', 'Desk chair', 'Modern Classic', chr008, 'NQ-FUR-054', ['office', 'bedroom'], 460,
     {'upholstery': ('leather', '#C4884F', .45), 'cushion': ('leather', '#CC9056', .42), 'metal': ('metal', '#9C7A4A', .35)}),
]


# ---------------------------------------------------------------- table board 03 (approved 2026-12-04)

def disc(m, role, cz, r, y0, y1, rc, sx=1.0):
    """A round (or, with sx, oval) solid: a full turn of the swept section, from the centre out."""
    m.sweep(role, r, cz, pi, 0.0, r, y0, y1, rc, sx=sx)


def tbl001(m):  # oval coffee table: a thin travertine slab on one broad oval pedestal
    W, D, H = 1.20, .70, .35
    disc(m, 'stone', D / 2, D / 2, .31, H, .012, sx=W / D)
    disc(m, 'stone', D / 2, D / 2 * .52, 0, .312, .01, sx=W / D * 1.05)
    return [W, D, H]


def tbl002(m):  # round coffee table of a nesting set: travertine top on a solid oak drum
    W, D, H = 1.00, 1.00, .40
    disc(m, 'stone', D / 2, D / 2, .355, H, .014)
    disc(m, 'wood', D / 2, D / 2 * .5, 0, .357, .02)  # half the top: the next table of the set slides under it
    return [W, D, H]


def tbl003(m):  # rectangular coffee table (board 03): a thick soft-edged top over a fluted base set just inside it
    W, D, H = 1.30, .70, .38
    m.box('wood', (0, H - .03, D / 2), (W, .06, D), .03)
    bw, bd, bh = W - .2, D - .2, H - .06                            # the top overhangs the base by 10 cm, as drawn
    m.box('wood', (0, bh / 2, D / 2), (bw - .02, bh, bd - .02), .01, small='mid')
    nx, nz = round(bw / .028), round(bd / .028)
    for k in range(nx):                                        # flutes all round the base
        x = -bw / 2 + bw * (k + .5) / nx
        for z in (D / 2 - bd / 2 + .002, D / 2 + bd / 2 - .002):
            m.cylinder('wood', (x, 0, z), (x, bh, z), .0125, caps=False)
    for k in range(nz):
        z = D / 2 - bd / 2 + bd * (k + .5) / nz
        for x in (-bw / 2 + .002, bw / 2 - .002):
            m.cylinder('wood', (x, 0, z), (x, bh, z), .0125, caps=False)
    return [W, D, H]

def tbl004(m):  # side table: a stone disc on a slim oak pedestal
    W, D, H = .45, .45, .50
    disc(m, 'stone', D / 2, D / 2, .45, H, .012)
    m.cylinder('wood', (0, .03, D / 2), (0, .452, D / 2), .05)
    disc(m, 'wood', D / 2, .17, 0, .03, .008)
    return [W, D, H]


def tbl005(m):  # dining table (board 03): a slim Calacatta top on two flared, waisted pedestals standing on brass bands
    W, D, H = 2.40, 1.05, .75
    m.box('marble', (0, H - .015, D / 2), (W, .03, D), .05, small='mid')
    for s in (-1, 1):
        x = s * .66
        secs = []
        for i in range(9):  # narrow at the foot, flaring out under the top
            u = i / 8
            f = u ** 2.2
            secs.append((.025 + (H - .03 - .025) * u, .16 + .10 * f, .11 + .07 * f, .05 + .03 * f))
        loft(m, 'wood', x, D / 2, secs, k=4)
        loft(m, 'metal', x, D / 2, [(0, .175, .125, .05), (.03, .175, .125, .05)], k=4)     # brass band at the foot
    return [W, D, H]

def tbl006(m):  # round dining table (board 03): travertine top on a finely fluted oak drum with a slim plinth
    W, D, H = 1.40, 1.40, .75
    disc(m, 'stone', D / 2, D / 2, .71, H, .014)
    disc(m, 'wood', D / 2, .29, .03, .712, .01)
    n = 48
    for k in range(n):  # close convex flutes: a scalloped drum, not loose sticks
        a = 2 * pi * k / n
        x, z = .292 * sin(a), D / 2 - .292 * cos(a)
        m.cylinder('wood', (x, .03, z), (x, .71, z), .0205, caps=False)
    disc(m, 'wood', D / 2, .315, 0, .03, .006)
    return [W, D, H]

def tbl007(m):  # bedside table: cream lacquer, waterfall sides, two rounded drawers, brass pulls, open base
    W, D, H = .55, .45, .50
    for s in (-1, 1):
        m.box('lacquer', (s * (W / 2 - .016), H / 2, D / 2), (.032, H, D), .014)
    m.box('lacquer', (0, H - .016, D / 2), (W, .032, D), .014)
    m.box('lacquer', (0, .085, D / 2 - .02), (W - .064, .012, D - .06), .004, small=True)
    for k in range(2):
        y = H - .032 - .1 - k * .175
        m.box('lacquer', (0, y, D / 2 + .005), (W - .07, .165, D - .04), .03, small='mid')
        m.cylinder('metal', (0, y + .035, D - .01), (0, y - .035, D - .01), .003, .008)
    return [W, D, H]


def tbl008(m):  # study desk: light oak, thin top, one slim drawer, slab legs
    W, D, H = 1.40, .65, .75
    m.box('wood', (0, H - .0175, D / 2), (W, .035, D), .012)
    for s in (-1, 1):
        m.box('wood', (s * (W / 2 - .018), (H - .035) / 2, D / 2), (.036, H - .035, D - .04), .01, small=True)
    m.box('wood', (0, H - .075, D / 2), (.80, .08, D - .1), .008, small=True)
    m.box('accent', (0, H - .052, D - .052), (.16, .012, .006), .003, small=True)  # recessed finger pull
    return [W, D, H]


TABLES = [
    ('NQ-TBL-001', 'Oval coffee table', 'Contemporary Luxury', tbl001, 'NQ-FUR-004', ['living', 'majlis'], 350,
     {'stone': ('stone', '#D9CDB8', .6)}),
    ('NQ-TBL-002', 'Round nesting coffee table', 'Warm Minimalism', tbl002, None, ['living'], 400,
     {'stone': ('stone', '#D9CDB8', .6)}),
    ('NQ-TBL-003', 'Fluted rectangular coffee table', 'Modern Classic', tbl003, None, ['living', 'majlis'], 380, {}),
    ('NQ-TBL-004', 'Pedestal side table', 'Contemporary Luxury', tbl004, 'NQ-FUR-005', ['living', 'bedroom'], 500,
     {'stone': ('stone', '#D9CDB8', .6)}),
    ('NQ-TBL-005', 'Two-pedestal dining table', 'Contemporary Luxury', tbl005, 'NQ-FUR-014', ['dining'], 750,
     {'marble': ('marble', '#FFFFFF', .1), 'metal': ('metal', '#B08D57', .35)}),
    ('NQ-TBL-006', 'Round dining table', 'Warm Minimalism', tbl006, 'NQ-FUR-015', ['dining'], 750,
     {'stone': ('stone', '#D9CDB8', .6)}),
    ('NQ-TBL-007', 'Bedside table', 'Contemporary Luxury', tbl007, 'NQ-FUR-021', ['bedroom'], 500,
     {'lacquer': ('lacquer', '#EFE9DE', .16), 'metal': ('metal', '#B08D57', .35)}),
    ('NQ-TBL-008', 'Study desk', 'Warm Minimalism', tbl008, 'NQ-FUR-027', ['office', 'bedroom'], 750,
     {'accent': ('fabric', '#6E5A44', .8)}),
]


# ---------------------------------------------------------------- bedroom board 04 and kitchen board 05 (approved 2026-12-04)

def slab(m, role, outline, z0, z1):
    """A flat solid from a convex outline in the x-y plane (counter-clockwise), from z0 to z1."""
    pts, nrm, idx = m.parts[role]
    for z, nz in ((z0, -1), (z1, 1)):  # caps
        c0 = len(pts) // 3
        for x, y in outline:
            pts.extend((x, y, z)); nrm.extend((0, 0, nz))
        for i in range(1, len(outline) - 1):
            idx.extend((c0, c0 + i, c0 + i + 1) if nz > 0 else (c0, c0 + i + 1, c0 + i))
    n = len(outline)
    for i in range(n):  # sides
        (ax, ay), (bx, by) = outline[i], outline[(i + 1) % n]
        ex, ey = by - ay, -(bx - ax); ln = sqrt(ex * ex + ey * ey) or 1.0
        c0 = len(pts) // 3
        for x, y, z in ((ax, ay, z0), (bx, by, z0), (bx, by, z1), (ax, ay, z1)):
            pts.extend((x, y, z)); nrm.extend((ex / ln, ey / ln, 0))
        idx.extend((c0, c0 + 1, c0 + 2, c0, c0 + 2, c0 + 3))


def draped_bedding(m, role, width, start, foot, top, fold, offset=0):
    """A continuous fabric surface over the mattress, with a gently uneven hem."""
    over = .055
    span = width / 2 + .01
    samples = 14 if m.q is LOD[0] else 8
    xs = [-span - over, -span - .035, -span - .015] + linspace(-span, span, samples) + [span + .015, span + .035, span + over]
    zs = sorted(set(linspace(start, foot, samples) +
                    [min(start + .07, foot), min(start + .13, foot), min(start + .21, foot),
                     foot + .015, foot + .035, foot + over]))

    def height(x, z):
        hem = max(0, abs(x) - span, z - foot) / over
        wave = .009 * sin(x * 21 + z * 4) * (.25 + .75 * hem)
        turn = .022 * 2.71828 ** (-((z - start - .13) / .065) ** 2) if fold else 0
        return top + .029 + offset + turn + wave - .16 * hem ** 2

    pts, normals, indices = m.parts[role]
    first = len(pts) // 3
    for j, z in enumerate(zs):
        for i, x in enumerate(xs):
            pts.extend((x, height(x, z), z))
            dx = (height(x + .001, z) - height(x - .001, z)) / .002
            dz = (height(x, z + .001) - height(x, z - .001)) / .002
            norm = sqrt(1 + dx * dx + dz * dz)
            normals.extend((-dx / norm, 1 / norm, -dz / norm))
            if i and j:
                d = first + j * len(xs) + i
                a = d - len(xs) - 1
                indices.extend((a, d - 1, a + 1, a + 1, d - 1, d))


def bedding(m, W, D, mz, top, duvet_frac=.74, pillows=2, sheet='linen', duvet='linen', throw='cushion', throw_frac=.62):
    m.box(sheet, (0, top - .11, mz + (D - mz) / 2 - .01), (W, .22, D - mz - .02), .05, small='mid')
    draped_bedding(m, duvet, W, D - (D - mz) * duvet_frac, D, top, True)
    draped_bedding(m, throw, W, D - (D - mz) * throw_frac, D, top, False, .009)
    pw = (W - .12) / pillows
    for k in range(pillows):
        m.box(sheet, (-W / 2 + .06 + pw * (k + .5), top + .11, mz + .2), (pw - .05, .17, .4), .07, pitch=.25, puff=.02, puff_faces=(1,), small='mid')

def bed001(m):  # king bed, tall channel-tufted linen headboard, upholstered base on a recessed oak plinth
    W, D, H, MW = 2.10, 2.20, 1.15, 1.82
    m.box('wood', (0, .03, D / 2 + .05), (W - .24, .06, D - .3), .01, small=True)
    m.box('upholstery', (0, .06 + .16, .1 + (D - .1) / 2), (MW + .14, .32, D - .1), .05)  # the base just wider than the mattress, as drawn
    bedding(m, MW, D - .04, .14, .60)
    m.box('upholstery', (0, .12 + (H - .12) / 2, .05), (W, H - .12, .1), .04)
    n = 13
    for i in range(n):
        w = (W - .06) / n
        m.box('upholstery', (-W / 2 + .03 + w * (i + .5), (.62 + H - .03) / 2, .13), (w + .004, H - .03 - .62, .07), w * .46, small='mid')
    return [W, D, H], [MW, D]


def bed002(m):  # king bed, honey oak wrap-around frame rising into a low headboard with an inset linen panel
    W, D, H, MW = 2.10, 2.20, 1.00, 1.86
    m.box('wood', (0, .05, D / 2 + .04), (W - .3, .1, D - .4), .02, small=True)
    m.box('wood', (0, .1 + .14, .1 + (D - .1) / 2), (W, .28, D - .1), .06)
    bedding(m, MW, D - .06, .14, .56)
    m.box('wood', (0, (H + .1) / 2, .055), (W, H - .1, .11), .06)
    m.box('upholstery', (0, .70, .12), (W - .26, .42, .04), .02, puff=.008, puff_faces=(2,), small='mid')
    return [W, D, H], [MW, D]


def bed003(m):  # queen bed on a low honey oak platform wider than the mattress, arched ivory boucle headboard
    W, D, H, MW = 1.86, 2.22, 1.05, 1.62
    m.box('wood', (0, .06, D / 2 + .06), (W - .36, .12, D - .4), .015, small=True)
    m.box('wood', (0, .12 + .03, D / 2), (W, .06, D), .012, small=True)
    bedding(m, MW, D - .1, .16, .40)
    hw, h0, hr = 1.70, .18, .62  # headboard: straight sides, half-oval top
    outline = [(-hw / 2, h0), (hw / 2, h0)] + [(hw / 2 * cos(pi * k / 12), (H - hr) + hr * sin(pi * k / 12)) for k in range(13)]
    slab(m, 'upholstery', outline, .02, .16)
    return [W, D, H], [MW, D]


def bed004(m):  # single bed: honey oak frame on slim tapered legs, linen headboard in a thin oak border
    W, D, H, MW = 1.05, 2.10, .95, .95
    for x in (-W / 2 + .03, W / 2 - .03):
        for z in (.03, D - .03):
            m.cylinder('wood', (x, 0, z), (x, .40 if z > .1 else .30, z), .016, .026)
    for s in (-1, 1):
        m.box('wood', (s * (W / 2 - .02), .33, D / 2), (.04, .14, D), .008, small=True)
    m.box('wood', (0, .33, D - .02), (W, .14, .04), .008, small=True)
    m.box('wood', (0, .26, D / 2), (W - .08, .02, D - .08), .004, small=True)
    bedding(m, MW, D - .03, .07, .53, pillows=1, throw='accent', throw_frac=.36)
    m.box('wood', (0, .3 + (H - .3) / 2, .025), (W, H - .3, .05), .01, small=True)
    m.box('upholstery', (0, .3 + (H - .3) / 2 + .01, .055), (W - .08, H - .3 - .08, .02), .01, puff=.006, puff_faces=(2,), small='mid')
    return [W, D, H], [MW, D]


def doors(m, role, W, H, y0, z, n, gap=.004, t=.02):
    dw = W / n
    for k in range(n):
        m.box(role, (-W / 2 + dw * (k + .5), y0 + H / 2, z + t / 2), (dw - gap, H, t), .003, small=True)
    return dw


def sto001(m):  # wardrobe: three full-height flush honey oak doors with recessed finger pulls
    W, D, H = 1.80, .60, 2.40
    m.box('accent', (0, .03, D / 2), (W - .08, .06, D - .08), .004, small=True)
    m.box('wood', (0, .06 + (H - .06) / 2, D / 2 - .01), (W, H - .06, D - .02), .006, small=True)
    dw = doors(m, 'wood', W - .02, H - .1, .08, D - .02, 3)
    for x in (-W / 2 + .01 + dw - .03, -W / 2 + .01 + 2 * dw - .03):
        m.box('accent', (x, 1.05, D + .0005), (.012, .9, .004), .002, small=True)
    return [W, D + .001, H]


def sto002(m):  # wardrobe: three fine-fluted honey oak doors, long brushed brass bar pulls
    W, D, H = 1.80, .60, 2.40
    m.box('wood', (0, .04, D / 2), (W - .1, .08, D - .1), .004, small=True)
    m.box('wood', (0, .08 + (H - .08) / 2, D / 2 - .01), (W, H - .08, D - .02), .006, small=True)
    dw = doors(m, 'wood', W - .04, H - .14, .1, D - .02, 3, t=.012)
    for k in range(3):
        x0 = -W / 2 + .02 + dw * k
        for f in range(18):
            x = x0 + dw * (f + .5) / 18
            m.cylinder('wood', (x, .11, D - .008 + .003), (x, H - .05, D - .008 + .003), .0085, caps=False)
    for x in (-W / 2 + .02 + dw - .05, -W / 2 + .02 + dw + .05, -W / 2 + .02 + 2 * dw - .05):
        m.cylinder('metal', (x, .75, D + .035), (x, 1.75, D + .035), .009)
        for y in (.78, 1.72):
            m.cylinder('metal', (x, y, D + .003), (x, y, D + .035), .006, caps=False)
    return [W, D + .045, H]


def sto003(m):  # chest of drawers (board 04): honey oak, five full-width drawers with shadow-gap pulls, softly radiused side edges
    W, D, H = 1.10, .50, 1.00
    m.box('wood', (0, .03, D / 2), (W - .08, .06, D - .08), .006, small=True)
    m.box('wood', (0, .06 + (H - .06) / 2, D / 2), (W, H - .06, D), .018)
    n, y0, y1 = 5, .085, H - .045
    dh = (y1 - y0) / n
    for k in range(n):
        y = y0 + dh * (k + .5)
        m.box('wood', (0, y - .006, D + .008), (W - .06, dh - .016, .018), .003, small=True)
        m.box('accent', (0, y + dh / 2 - .012, D + .012), (W - .1, .01, .012), .002, small=True)
    return [W, D + .018, H]

def sto004(m):  # dressing table: travertine top on two rounded oak drawer pedestals, clear knee space, brass pulls
    W, D, H = 1.40, .50, .76
    m.box('stone', (0, H - .02, D / 2), (W, .04, D), .04, small='mid')
    for s in (-1, 1):
        x = s * (W / 2 - .22)
        m.box('wood', (x, .03, D / 2 - .01), (.38, .06, D - .08), .03, small=True)
        m.box('wood', (x, .06 + (H - .1) / 2, D / 2 - .01), (.42, H - .1, D - .04), .05, small='mid')
        for k in range(3):
            y = .09 + (H - .14) * (k + .5) / 3
            m.box('wood', (x, y, D - .02), (.37, (H - .14) / 3 - .012, .018), .003, small=True)
            m.cylinder('metal', (x - .05, y + .05, D - .005), (x + .05, y + .05, D - .005), .006)
    m.box('wood', (0, H - .095, D / 2), (W - .88, .11, D - .06), .006, small=True)
    m.cylinder('metal', (-.05, H - .095, D - .025), (.05, H - .095, D - .025), .006)
    return [W, D, H]


def base_cabinet(m, W, D, H, n_doors=1, top='stone', top_t=.035, carcass=None):
    m.box('wood', (0, .05, (D - .08) / 2), (W, .1, D - .08), .004, small=True)
    ch = carcass or H - top_t - .1  # a sink's carcass stops below the basin
    m.box('wood', (0, .1 + ch / 2, (D - .02) / 2), (W, ch, D - .02), .004, small=True)
    if carcass:  # ...but its sides and back still run up to the worktop: no seeing through to the basin
        sh = H - top_t - .1
        for s in (-1, 1):
            m.box('wood', (s * (W / 2 - .009), .1 + sh / 2, (D - .02) / 2), (.018, sh, D - .02), .003, small=True)
        m.box('wood', (0, .1 + sh / 2, .009), (W - .036, sh, .018), .003, small=True)
    fh = H - top_t - .1 - .03
    doors(m, 'wood', W - .004, fh, .1, D - .02, n_doors, gap=.006 if n_doors > 1 else .004, t=.018)
    m.box('accent', (0, H - top_t - .015, D - .012), (W - .02, .02, .016), .002, small=True)  # finger groove under the top


def kit001(m):  # base cabinet: handle-less honey oak door, travertine worktop, recessed plinth
    W, D, H = .60, .60, .90
    base_cabinet(m, W, D, H)
    m.box('stone', (0, H - .0175, D / 2), (W, .035, D), .004, small=True)
    return [W, D, H]


def kit002(m):  # wall cabinet: one push-open flush honey oak door (origin at the cabinet's base)
    W, D, H = .60, .35, .75
    m.box('wood', (0, H / 2, (D - .018) / 2), (W, H, D - .018), .004, small=True)
    m.box('wood', (0, H / 2, D - .009), (W - .004, H - .004, .018), .003, small=True)
    return [W, D, H]


def kit003(m):  # island: fluted honey oak body, Calacatta top overhanging one long side for stools
    W, D, H, BD = 2.40, 1.00, .92, .68
    m.box('accent', (0, .04, BD / 2), (W - .12, .08, BD - .1), .004, small=True)
    m.box('wood', (0, .08 + (H - .05 - .08) / 2, BD / 2), (W - .06, H - .05 - .08, BD - .04), .006, small=True)
    y0, y1 = .08, H - .05
    nl = 60
    for k in range(nl):
        x = -(W - .08) / 2 + (W - .08) * (k + .5) / nl
        for z in (.02, BD - .02):
            m.cylinder('wood', (x, y0, z), (x, y1, z), .019, caps=False)
    ns = 16
    for k in range(ns):
        z = .03 + (BD - .06) * (k + .5) / ns
        for x in (-(W - .06) / 2, (W - .06) / 2):
            m.cylinder('wood', (x, y0, z), (x, y1, z), .019, caps=False)
    m.box('marble', (0, H - .025, D / 2), (W, .05, D), .01, small='mid')
    return [W, D, H]


def kit004(m):  # counter stool for the island: the chair board's NQ-CHR-007 design
    return chr007(m)


def kit005(m):  # tall fridge column: brushed steel French-door fridge framed in honey oak
    W, D, H = .90, .70, 1.90
    for s in (-1, 1):
        m.box('wood', (s * (W / 2 - .02), H / 2, D / 2), (.04, H, D), .004, small=True)
    m.box('wood', (0, H - .05, D / 2), (W, .1, D), .004, small=True)
    m.box('wood', (0, .04, D / 2 - .03), (W - .08, .08, D - .06), .004, small=True)
    iw = W - .08
    m.box('steel', (0, .08 + (H - .18) / 2, (D - .06) / 2), (iw - .004, H - .18, D - .06), .004, small=True)
    for s in (-1, 1):
        m.box('steel', (s * iw / 4, 1.16, D - .035), (iw / 2 - .008, 1.06, .05), .008, small=True)
        m.cylinder('steel', (-s * .025, .82, D + .03), (-s * .025, 1.5, D + .03), .009)
    m.box('steel', (0, .09 + .26, D - .035), (iw - .008, .52, .05), .008, small=True)
    m.cylinder('steel', (-.25, .55, D + .03), (.25, .55, D + .03), .009)
    return [W, D + .04, H]


def kit006(m):  # oven tower: honey oak handle-less doors above and below a black glass oven
    W, D, H = .60, .57, 2.10
    m.box('wood', (0, .05, (D - .08) / 2), (W, .1, D - .08), .004, small=True)
    m.box('wood', (0, .1 + (H - .1) / 2, (D - .02) / 2), (W, H - .1, D - .02), .004, small=True)
    m.box('wood', (0, .1 + .26, D - .009), (W - .004, .52, .018), .003, small=True)
    m.box('wood', (0, 1.25 + (H - 1.25 - .003) / 2, D - .009), (W - .004, H - 1.25 - .003, .018), .003, small=True)
    m.box('steel', (0, 1.205, D - .008), (W - .01, .07, .016), .002, small=True)
    m.box('glass', (0, .64 + .26, D - .01), (W - .02, .52, .02), .004, small=True)
    m.cylinder('steel', (-.22, 1.12, D + .02), (.22, 1.12, D + .02), .007)
    for x in (-.2, .2):
        m.cylinder('steel', (x, 1.12, D), (x, 1.12, D + .02), .005, caps=False)
    return [W, D + .027, H]


def kit007(m):  # sink module: handle-less oak doors, travertine top, undermounted steel basin, gooseneck tap
    W, D, H = .80, .60, .90
    base_cabinet(m, W, D, H, n_doors=2, carcass=.5)
    bw, bd, t, y = .56, .38, .035, H - .0175
    z0, z1 = .12, .12 + bd
    m.box('stone', (0, y, z0 / 2), (W, t, z0), .003, small=True)
    m.box('stone', (0, y, (z1 + D) / 2), (W, t, D - z1), .003, small=True)
    for s in (-1, 1):
        m.box('stone', (s * (bw / 2 + (W - bw) / 4), y, (z0 + z1) / 2), ((W - bw) / 2, t, bd), .003, small=True)
    m.box('steel', (0, H - .035 - .2, (z0 + z1) / 2), (bw, .01, bd), .002, small=True)
    for s in (-1, 1):
        m.box('steel', (s * bw / 2, H - .035 - .1, (z0 + z1) / 2), (.008, .2, bd), .002, small=True)
        m.box('steel', (0, H - .035 - .1, (z0 + z1) / 2 + s * bd / 2), (bw, .2, .008), .002, small=True)
    m.cylinder('steel', (0, H, .06), (0, H + .3, .06), .016, .013)
    prev = (0, H + .3, .06)
    for k in range(1, 7):
        a = pi * k / 6
        p = (0, H + .3 + .1 * sin(a), .06 + .1 - .1 * cos(a))
        m.cylinder('steel', prev, p, .012)
        prev = p
    m.cylinder('steel', prev, (0, prev[1] - .05, prev[2]), .012)
    return [W, D, H + .4]


def kit008(m):  # freestanding range cooker: off-white enamel, five-burner gas hob, glass oven door, brass knobs and handle
    W, D, H = .90, .60, .90
    for x in (-W / 2 + .05, W / 2 - .05):
        for z in (.06, D - .06):
            m.box('enamel', (x, .04, z), (.05, .08, .05), .006, small=True)
    m.box('enamel', (0, .08 + (H - .08 - .04) / 2, D / 2 - .01), (W, H - .12, D - .02), .015)
    m.box('steel', (0, H - .02, D / 2), (W, .04, D), .006, small=True)
    for x, z in ((-.3, .17), (-.3, .43), (0, .3), (.3, .17), (.3, .43)):
        m.cylinder('glass', (x, H, z), (x, H + .012, z), .055 if x == 0 else .045)
    for x in (-.3, 0, .3):  # cast-iron grates: two bars each way per section
        for dx in (-.07, .07):
            m.box('glass', (x + dx, H + .022, D / 2), (.012, .014, D - .06), .003, small=True)
        for z in (D / 2 - .13, D / 2 + .13):
            m.box('glass', (x, H + .022, z), (.27, .014, .012), .003, small=True)
    for k in range(5):
        x = -.32 + .16 * k
        m.cylinder('metal', (x, H - .1, D - .02), (x, H - .1, D + .025), .022)
    m.box('enamel', (0, .12 + .29, D - .015), (W - .06, .58, .03), .01, small=True)
    m.box('glass', (0, .14 + .25, D + .002), (W - .2, .40, .01), .004, small=True)
    m.cylinder('metal', (-.36, .71, D + .045), (.36, .71, D + .045), .011)
    for x in (-.34, .34):
        m.cylinder('metal', (x, .71, D), (x, .71, D + .045), .007, caps=False)
    return [W, D + .058, H + .032]


BEDROOM = [
    ('NQ-BED-001', 'King bed, channel-tufted headboard', 'Contemporary Luxury', bed001, 'NQ-FUR-020', ['bedroom'], 600,
     {'upholstery': ('fabric', '#D7CCB9', .95), 'cushion': ('fabric', '#CBBDA6', .96), 'linen': ('fabric', '#F3F0EA', .95)}),
    ('NQ-BED-002', 'King bed, wrap-around oak frame', 'Warm Minimalism', bed002, 'NQ-FUR-020', ['bedroom'], 560,
     {'upholstery': ('fabric', '#D9D0C1', .95), 'cushion': ('fabric', '#B9A78E', .96), 'linen': ('fabric', '#F3F0EA', .95)}),
    ('NQ-BED-003', 'Queen bed, low platform, arched headboard', 'Warm Minimalism', bed003, 'NQ-FUR-025', ['bedroom'], 400,
     {'upholstery': ('boucle', '#EAE3D6', .98), 'cushion': ('fabric', '#C2B39C', .96), 'linen': ('fabric', '#F3F0EA', .95)}),
    ('NQ-BED-004', 'Single bed', 'Modern Classic', bed004, 'NQ-FUR-026', ['bedroom', 'kids'], 530,
     {'upholstery': ('fabric', '#D6CBB8', .95), 'linen': ('fabric', '#F3F0EA', .95), 'accent': ('fabric', '#BBA88E', .97)}),
    ('NQ-STO-001', 'Wardrobe, flush panel doors', 'Warm Minimalism', sto001, 'NQ-FUR-029', ['bedroom'], 0,
     {'accent': ('fabric', '#4A3F33', .8)}),
    ('NQ-STO-002', 'Wardrobe, fluted doors', 'Contemporary Luxury', sto002, 'NQ-FUR-029', ['bedroom'], 0,
     {'metal': ('metal', '#B08D57', .35)}),
    ('NQ-STO-003', 'Chest of drawers', 'Warm Minimalism', sto003, 'NQ-FUR-024', ['bedroom'], 0,
     {'accent': ('fabric', '#4A3F33', .8)}),
    ('NQ-STO-004', 'Dressing table', 'Contemporary Luxury', sto004, 'NQ-FUR-023', ['bedroom'], 760,
     {'stone': ('stone', '#D9CDB8', .6), 'metal': ('metal', '#B08D57', .35)}),
]

KITCHEN = [
    ('NQ-KIT-001', 'Base cabinet with travertine worktop', 'Warm Minimalism', kit001, 'NQ-FUR-037', ['kitchen'], 900,
     {'stone': ('stone', '#D9CDB8', .6), 'accent': ('fabric', '#4A3F33', .8)}),
    ('NQ-KIT-002', 'Wall cabinet', 'Warm Minimalism', kit002, 'NQ-FUR-038', ['kitchen'], 0, {}),
    ('NQ-KIT-003', 'Fluted kitchen island, Calacatta top', 'Contemporary Luxury', kit003, 'NQ-FUR-039', ['kitchen'], 920,
     {'marble': ('marble', '#FFFFFF', .1), 'accent': ('fabric', '#4A3F33', .8)}),
    ('NQ-KIT-004', 'Bar stool', 'Contemporary Luxury', kit004, 'NQ-FUR-040', ['kitchen'], 650,
     {'upholstery': ('fabric', '#CDBFA8', .95), 'cushion': ('fabric', '#D3C6B0', .95), 'metal': ('metal', '#9C7B4E', .35)}),
    ('NQ-KIT-005', 'Fridge column', 'Modern Classic', kit005, 'NQ-FUR-041', ['kitchen'], 0,
     {'steel': ('steel', '#C3C5C4', .37)}),
    ('NQ-KIT-006', 'Oven tower', 'Contemporary Luxury', kit006, 'NQ-FUR-042', ['kitchen'], 0,
     {'steel': ('steel', '#C3C5C4', .37), 'glass': ('glass', '#191D20', .22)}),
    ('NQ-KIT-007', 'Sink module', 'Warm Minimalism', kit007, 'NQ-FUR-043', ['kitchen'], 900,
     {'stone': ('stone', '#D9CDB8', .6), 'steel': ('steel', '#C3C5C4', .37), 'accent': ('fabric', '#4A3F33', .8)}),
    ('NQ-KIT-008', 'Range cooker', 'Modern Classic', kit008, None, ['kitchen'], 900,
     {'enamel': ('enamel', '#ECE6DA', .3), 'steel': ('steel', '#C3C5C4', .37), 'glass': ('glass', '#191D20', .22),
      'metal': ('metal', '#B08D57', .35)}),
]


def main():
    catalog_path = ROOT / 'catalog.json'
    catalog = json.loads(catalog_path.read_text(encoding='utf-8')) if catalog_path.exists() else {}
    index = {'library': 'NITAQ Furniture Library', 'version': '1.0', 'units': 'm',
             'pivot': 'floor at center of rear edge', 'forward': '+Z', 'woodFinish': 'house honey oak', 'items': []}
    for kind, folder, board in (('sofa', 'sofas', BOARD), ('chair', 'chairs', CHAIRS), ('table', 'tables', TABLES),
                                ('bed', 'beds', BEDROOM[:4]), ('storage', 'storage', BEDROOM[4:]), ('kitchen', 'kitchen', KITCHEN)):
     for code, name, direction, build, cat, rooms, seat_mm, fin in board:
         finishes = {r: {'kind': k, 'color': c, 'rough': g} for r, (k, c, g) in fin.items()}
         finishes['wood'] = {'kind': 'wood', 'color': '#B48A5A', 'rough': .55}
         files, tris, used = {}, {}, None
         for lod, fname in ((0, 'model.glb'), (1, 'lod1.glb')):
             m = Model(lod)
             res = build(m)
             size, shape = res if isinstance(res, tuple) else (res, None)
             bx, by, bz = m.bounds()
             assert by[0] > -0.002 and bz[0] > -0.002 and abs(bx[0] + bx[1]) < 0.02, (code, bx, by, bz)
             b = [round(bx[1] - bx[0], 3), round(bz[1], 3), round(by[1], 3)]
             bounds = b if lod == 0 else [max(x, y) for x, y in zip(bounds, b)]  # the card holds both levels of detail
             path = ROOT / folder / code / fname
             tris[fname] = m.write(path, finishes)
             used = used or sorted(m.parts)
             files[fname] = path.stat().st_size
         meta = {'code': code, 'name': name, 'type': kind, 'direction': direction, 'rooms': rooms,
                 'catalogueV2': cat, 'dimensionsM': bounds, 'dimensionOrder': 'width,depth,height', 'seatHeightMm': seat_mm,
                 'finishes': finishes, 'lod': {'model.glb': {'triangles': tris['model.glb'], 'bytes': files['model.glb']},
                                               'lod1.glb': {'triangles': tris['lod1.glb'], 'bytes': files['lod1.glb']}},
                 'units': 'm', 'pivot': 'floor at center of rear edge', 'forward': '+Z',
                 'source': 'generated by tools/revit/build-furniture-library.py from the approved NITAQ furniture boards',
                 'licence': 'original NITAQ geometry'}
         if shape and kind == 'bed':
             meta.update(mattress=shape)
         elif shape:
             meta.update(mainDepth=shape[0], returnWidth=shape[1])
         (ROOT / folder / code / 'metadata.json').write_text(json.dumps(meta, indent=2) + '\n', encoding='utf-8')
         index['items'].append({'code': code, 'type': kind, 'name': name, 'direction': direction, 'rooms': rooms,
                                'path': folder + '/' + code + '/'})
         card = {'code': code, 'type': kind, 'file': folder + '/' + code + '/model.glb', 'lod1': folder + '/' + code + '/lod1.glb', 'bounds': bounds,
                 'bytes': files['model.glb'], 'triangles': tris['model.glb'], 'materialSlots': used,
                 'finishes': {r: finishes[r] for r in used}, 'rooms': rooms, 'units': 'm', 'pivot': 'floor at center of rear edge', 'forward': '+Z'}
         if shape and kind == 'bed':
             card.update(mattress=shape)  # mattress width and bed length: the Revit bed's mattress maps onto it
         elif shape:
             card.update(mainDepth=shape[0], returnWidth=shape[1])
         catalog[code] = card
         print(code, bounds, tris, files)
    (ROOT / 'index.json').write_text(json.dumps(index, indent=2) + '\n', encoding='utf-8')
    catalog_path.write_text(json.dumps(catalog, indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()
