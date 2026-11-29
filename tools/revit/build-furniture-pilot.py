# Generate original, texture-free GLBs for the Showcase pilot. Python 3, standard library only.
from collections import defaultdict
from math import cos, sin, sqrt
from pathlib import Path
import json
import struct

OUT = Path(__file__).resolve().parents[2] / 'public' / 'showcase' / 'furniture'


class Model:
    def __init__(self):
        self.parts = defaultdict(lambda: ([], [], []))

    def box(self, role, center, size, radius, tilt=0):
        points, normals, indices = self.parts[role]
        half = [value / 2 for value in size]
        r = min(radius, min(half) * 0.95)
        core = [h - r for h in half]
        grid = [[-h, -h + r * .30, -h + r, h - r, h - r * .30, h] for h in half]
        c, s = cos(tilt), sin(tilt)
        for axis in range(3):
            u, v = (axis + 1) % 3, (axis + 2) % 3
            for sign in (-1, 1):
                start = len(points) // 3
                for y in grid[v]:
                    for x in grid[u]:
                        p = [0., 0., 0.]
                        p[axis], p[u], p[v] = half[axis] * sign, x, y
                        inner = [max(-h, min(h, a)) for h, a in zip(core, p)]
                        n = [a - b for a, b in zip(p, inner)]
                        length = sqrt(sum(value * value for value in n))
                        n = [value / length for value in n]
                        px, py, pz = [a + b * r for a, b in zip(inner, n)]
                        nx, ny, nz = n
                        points.extend((center[0] + px, center[1] + c * py - s * pz, center[2] + s * py + c * pz))
                        normals.extend((nx, c * ny - s * nz, s * ny + c * nz))
                for row in range(5):
                    for col in range(5):
                        a = start + row * 6 + col
                        faces = (a, a + 1, a + 6, a + 1, a + 7, a + 6)
                        indices.extend(faces if sign > 0 else (faces[2], faces[1], faces[0], faces[5], faces[4], faces[3]))

    def write(self, path):
        data = bytearray()
        views, accessors, materials, primitives = [], [], [], []

        def accessor(values, component, dimension, bounds=False):
            fmt, target = ('H', 34963) if component == 5123 else ('f', 34962)
            block = struct.pack('<' + fmt * len(values), *values)
            views.append({'buffer': 0, 'byteOffset': len(data), 'byteLength': len(block), 'target': target})
            data.extend(block)
            data.extend(bytes(-len(data) % 4))
            entry = {'bufferView': len(views) - 1, 'componentType': component, 'count': len(values) // dimension,
                     'type': 'SCALAR' if dimension == 1 else 'VEC3'}
            if bounds:
                entry.update(min=[min(values[a::3]) for a in range(3)], max=[max(values[a::3]) for a in range(3)])
            accessors.append(entry)
            return len(accessors) - 1

        colors = {'upholstery': [.53, .42, .32, 1], 'linen': [.86, .82, .76, 1],
                  'walnut': [.14, .08, .045, 1], 'accent': [.42, .19, .12, 1]}
        for role, (points, normals, indices) in self.parts.items():
            materials.append({'name': role, 'pbrMetallicRoughness': {
                'baseColorFactor': colors[role], 'metallicFactor': 0, 'roughnessFactor': .50 if role == 'walnut' else .94}})
            primitives.append({'material': len(materials) - 1, 'indices': accessor(indices, 5123, 1),
                               'attributes': {'POSITION': accessor(points, 5126, 3, True),
                                              'NORMAL': accessor(normals, 5126, 3)}})
        doc = {'asset': {'version': '2.0', 'generator': 'NITAQ Furniture Pilot'},
               'scene': 0, 'scenes': [{'nodes': [0]}], 'nodes': [{'mesh': 0}],
               'meshes': [{'primitives': primitives}], 'materials': materials,
               'bufferViews': views, 'accessors': accessors, 'buffers': [{'byteLength': len(data)}]}
        header = json.dumps(doc, separators=(',', ':')).encode()
        header += b' ' * (-len(header) % 4)
        path.write_bytes(struct.pack('<4sII', b'glTF', 2, 28 + len(header) + len(data)) +
                         struct.pack('<I4s', len(header), b'JSON') + header +
                         struct.pack('<I4s', len(data), b'BIN\x00') + data)
        return sum(len(part[2]) // 3 for part in self.parts.values())


def sofa(sectional):
    model = Model()
    box = model.box
    # Origin at the floor, at the center of the rear edge. Front is +Z.
    w, d, h = (2.80, 1.90 if sectional else .96, .83)
    main_depth, return_width = .96, .98
    box('walnut', (0, .07, .48), (w - .12, .08, .82), .025)
    box('upholstery', (0, .215, .48), (w, .25, .96), .08)
    if sectional:
        box('walnut', (.91, .07, 1.40), (.86, .08, .92), .025)
        box('upholstery', (.91, .215, 1.40), (return_width, .25, 1.0), .08)
    box('upholstery', (0, .44, .096), (w, .70, .192), .069)
    for side in (-1, 1):
        if sectional and side > 0:
            continue
        box('upholstery', (side * 1.29, .355, .555), (.22, .51, .80), .089)
    for x in (-.79, .01, .82):
        chaise = sectional and x > .5
        z = (d + .245) / 2 if chaise else .59
        box('upholstery', (x if not chaise else .91, .382, z), (.78 if not chaise else .96, .15, d - .255 if chaise else .72), .058)
        box('upholstery', (x, .638, .246), (.78, .36, .18), .072, -.12)
    box('linen', (-.89, .60, .416), (.42, .37, .12), .055, -.19)
    box('accent', (.80, .565, .415), (.43, .26, .12), .05, -.16)
    return model, [w, d, h], [main_depth, return_width] if sectional else None


def bed():
    model = Model()
    box = model.box
    box('walnut', (0, .047, 1.08), (1.72, .094, 1.90), .035)
    box('upholstery', (0, .22, 1.15), (1.89, .32, 2.10), .105)
    box('linen', (0, .444, 1.16), (1.83, .24, 1.98), .073)
    box('upholstery', (0, .649, .078), (1.94, 1.25, .156), .072)
    for i in range(8):
        box('upholstery', ((i - 3.5) * .232, .853, .144), (.221, .805, .117), .055)
    box('linen', (0, .533, 1.398), (1.88, .111, 1.572), .052)
    box('linen', (0, .582, .827), (1.86, .085, .24), .041)
    for x in (-.461, .461):
        box('linen', (x, .679, .405), (.80, .29, .25), .082, -.30)
    box('accent', (0, .597, 1.824), (1.87, .028, .51), .012)
    return model, [1.94, 2.20, 1.274], None


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    catalog = {}
    for key, code, design in (('sofa', 'NQ-FUR-001', sofa(False)),
                              ('sectional', 'NQ-FUR-007', sofa(True)),
                              ('bed', 'NQ-FUR-020', bed())):
        model, size, shape = design
        file = OUT / (key + '.glb')
        triangles = model.write(file)
        card = {'code': code, 'file': file.name, 'bounds': size, 'bytes': file.stat().st_size, 'triangles': triangles,
                'materialSlots': list(model.parts), 'units': 'm', 'pivot': 'floor at center of rear edge', 'forward': '+Z'}
        if shape:
            card.update(mainDepth=shape[0], returnWidth=shape[1])
        catalog[key] = card
    (OUT / 'catalog.json').write_text(json.dumps(catalog, indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()
