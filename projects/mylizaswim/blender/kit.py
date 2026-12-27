"""Boîte à outils de modélisation (bpy). Tout est écrit dans le repère du site : x, y vers le haut, z vers la caméra."""
import bpy, bmesh, math, os, re, random
import numpy as np
from mathutils import Vector, Matrix, Euler, noise

TAU = math.tau
R = random.Random(20261225)
S = {'zone': 'hall', 'group': '', 'kind': None}   # contexte courant : zone, objet cliquable, mode de cuisson
OBJS = []


def V(x, y, z):
    """site -> Blender"""
    return Vector((x, -z, y))


class ctx:
    def __init__(self, **k): self.k = k
    def __enter__(self): self.old = dict(S); S.update(self.k)
    def __exit__(self, *a): S.update(self.old)


def finish(me, mat, name='m', kind=None, smooth=40, uvrot=None, uv=None):
    """enregistre un maillage déjà dans le repère Blender"""
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    if smooth is not None:
        me.shade_smooth()
        if smooth < 180: me.set_sharp_from_angle(angle=math.radians(smooth))
    ob['mat'] = mat; ob['zone'] = S['zone']; ob['group'] = S['group']
    ob['kind'] = kind or S['kind'] or 'lm'
    ob['uvrot'] = -1 if uvrot is None else int(uvrot)
    ob['hasuv'] = int(uv is not None)
    if uv is not None:
        l = me.uv_layers.new(name='uv'); l.data.foreach_set('uv', np.asarray(uv, np.float32).ravel())
    OBJS.append(ob)
    return ob


def from_bm(bm, mat, M=None, **k):
    if M is not None: bm.transform(M)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    # volume fermé retourné : ses faces regarderaient vers l'intérieur et la lumière cuite serait noire
    if all(e.is_manifold for e in bm.edges) and bm.calc_volume(signed=True) < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces)
    me = bpy.data.meshes.new('m'); bm.to_mesh(me); bm.free()
    return finish(me, mat, **k)


def place(c, rot=(0, 0, 0)):
    """matrice : position site + rotation (x, y, z du site, en radians, ordre XYZ)"""
    e = Matrix.Rotation(rot[1], 4, 'Z') @ Matrix.Rotation(-rot[2], 4, 'Y') @ Matrix.Rotation(rot[0], 4, 'X')
    return Matrix.Translation(V(*c)) @ e


def box(c, s, mat, bevel=.008, seg=2, rot=(0, 0, 0), **k):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=(s[0], s[2], s[1]), verts=bm.verts)
    b = min(bevel, min(s) * .45)
    if b > 5e-4: bmesh.ops.bevel(bm, geom=bm.edges[:], offset=b, segments=seg, profile=.5, affect='EDGES')
    return from_bm(bm, mat, place(c, rot), **k)


def bar(x, y, z0, z1, w, h, tilt, mat, n, **k):
    """longue lame (3 faces vues), découpée dans la longueur pour porter la lumière par sommet"""
    c, s_ = math.cos(tilt), math.sin(tilt); P = [(-w / 2, h / 2), (-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2)]; vs, fs = [], []
    for i in range(n + 1):
        z = z0 + (z1 - z0) * i / n
        vs += [V(x + a * c - b * s_, y + a * s_ + b * c, z) for a, b in P]
    for i in range(n):
        for j in range(3): fs.append((i * 4 + j, i * 4 + j + 1, i * 4 + j + 5, i * 4 + j + 4))
    me = bpy.data.meshes.new('bar'); me.from_pydata(vs, [], fs); me.update()
    return finish(me, mat, smooth=30, kind='vc', **k)


def soft(c, s, mat, r=.06, puff=.02, rot=(0, 0, 0), sub=6, seed=0, **k):
    """coussin d'assise : boîte arrondie, bombée, avec de légers plis"""
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=sub, use_grid_fill=True)
    hx, hy, hz = s[0] / 2, s[2] / 2, s[1] / 2
    for v in bm.verts:
        p = Vector((v.co.x * s[0], v.co.y * s[2], v.co.z * s[1]))
        q = Vector((max(-hx + r, min(hx - r, p.x)), max(-hy + r, min(hy - r, p.y)), max(-hz + r, min(hz - r, p.z))))
        d = p - q
        if d.length > 1e-6: p = q + d.normalized() * min(r, max(abs(d.x), abs(d.y), abs(d.z)))
        a, b, g = v.co.x * 2, v.co.y * 2, v.co.z * 2
        p.z += puff * g * (1 - a * a) * (1 - b * b)
        p.x += puff * .5 * a * (1 - b * b) * (1 - g * g); p.y += puff * .5 * b * (1 - a * a) * (1 - g * g)
        p += noise.noise_vector(p * 5 + Vector((seed * 3.1, 0, 0))) * puff * .16
        v.co = p
    return from_bm(bm, mat, place(c, rot), smooth=180, **k)


def pillow(c, w, h, t, mat, rot=(0, 0, 0), seed=0, n=12, **k):
    """coussin décoratif, coins pincés (debout, face vers +z)"""
    bm = bmesh.new(); g = {}
    for sd in (1, -1):
        for i in range(n + 1):
            for j in range(n + 1):
                if sd < 0 and (i in (0, n) or j in (0, n)): g[sd, i, j] = g[1, i, j]; continue
                u, v = i / n * 2 - 1, j / n * 2 - 1
                e = (1 - abs(u) ** 2.6) * (1 - abs(v) ** 2.6)
                pin = 1 - .07 * (1 - abs(u) ** 1.4) * abs(v) ** 6 - .07 * (1 - abs(v) ** 1.4) * abs(u) ** 6
                z = t / 2 * max(e, 0) ** .48 * sd
                wr = noise.noise(Vector((u * 2.2, v * 2.2, seed * 7.7 + sd))) * t * .14 * max(e, 0) ** .5
                g[sd, i, j] = bm.verts.new((u * w / 2 * pin, -(z + wr), v * h / 2 * pin))
        for i in range(n):
            for j in range(n):
                q = [g[sd, i, j], g[sd, i + 1, j], g[sd, i + 1, j + 1], g[sd, i, j + 1]]
                bm.faces.new(q if sd > 0 else q[::-1])
    return from_bm(bm, mat, place(c, rot), smooth=180, **k)


def lathe(c, prof, mat, seg=48, rot=(0, 0, 0), smooth=35, flute=0, fdepth=.0, **k):
    """révolution d'un profil [(rayon, hauteur)] ; flute = nombre de cannelures"""
    bm = bmesh.new(); rings = []
    for r, y in prof:
        if r < 1e-5: rings.append([bm.verts.new((0, 0, y))]); continue
        ring = []
        for i in range(seg):
            a = i / seg * TAU
            rr = r - (fdepth * (.5 - .5 * math.cos(a * flute)) if flute else 0)
            ring.append(bm.verts.new((math.cos(a) * rr, math.sin(a) * rr, y)))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for i in range(seg):
            j = (i + 1) % seg
            if len(a) == 1 and len(b) == 1: continue
            if len(a) == 1: bm.faces.new((a[0], b[i], b[j]))
            elif len(b) == 1: bm.faces.new((a[i], b[0], a[j]))
            else: bm.faces.new((a[i], a[j], b[j], b[i]))
    return from_bm(bm, mat, place(c, rot), smooth=smooth, **k)


def cyl(c, r, h, mat, seg=32, r2=None, bevel=.004, rot=(0, 0, 0), **k):
    """cylindre centré, arêtes adoucies"""
    r2 = r if r2 is None else r2; b = min(bevel, h * .4, min(r, r2) * .5)
    return lathe(c, [(0, -h / 2), (r - b, -h / 2), (r, -h / 2 + b), (r2, h / 2 - b), (r2 - b, h / 2), (0, h / 2)], mat, seg, rot, **k)


def ball(c, r, mat, seg=24, squash=1, **k):
    n = seg // 2
    return lathe(c, [(math.sin(i / n * math.pi) * r, -math.cos(i / n * math.pi) * r * squash) for i in range(n + 1)], mat, seg, smooth=180, **k)


def catmull(pts, n):
    P = [Vector(p) for p in pts]; P = [P[0] * 2 - P[1]] + P + [P[-1] * 2 - P[-2]]
    out = []
    for i in range(1, len(P) - 2):
        a, b, c, d = P[i - 1:i + 3]
        for j in range(n):
            t = j / n
            out.append(.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out + [P[-2]]


def tube(pts, r, mat, seg=10, n=6, raw=False, taper=1, **k):
    """tube le long de points (site) ; taper = rayon final / initial"""
    path = [Vector(p) for p in pts] if raw else catmull(pts, n)
    path = [V(*p) for p in path]
    bm = bmesh.new(); T0 = None; N = None; rings = []
    for i, p in enumerate(path):
        t = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        if N is None: N = t.orthogonal().normalized()
        else: N = (N - t * N.dot(t)).normalized()
        Bv = t.cross(N); rr = (r[i] if isinstance(r, (list, tuple)) else r * (1 + (taper - 1) * i / (len(path) - 1)))
        rings.append([bm.verts.new(p + (N * math.cos(a) + Bv * math.sin(a)) * rr) for a in [j / seg * TAU for j in range(seg)]])
    for a, b in zip(rings, rings[1:]):
        for j in range(seg): bm.faces.new((a[j], a[(j + 1) % seg], b[(j + 1) % seg], b[j]))
    bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1])
    return from_bm(bm, mat, smooth=50, **k)


def sweep(path, prof, mat, closed=False, smooth=40, cap=True, **k):
    """balaye un profil fermé [(vers l'extérieur, hauteur)] le long d'un chemin au sol [(x, z)] ; l'extérieur est à droite du chemin"""
    n = len(path); bm = bmesh.new(); rings = []
    for i, (x, z) in enumerate(path):
        a = path[(i - 1) % n] if closed or i else path[0]; b = path[(i + 1) % n] if closed or i < n - 1 else path[-1]
        d1 = Vector((x - a[0], z - a[1])); d2 = Vector((b[0] - x, b[1] - z))
        d1 = d1.normalized() if d1.length > 1e-9 else d2.normalized(); d2 = d2.normalized() if d2.length > 1e-9 else d1
        t = (d1 + d2).normalized(); nx, nz = -t.y, t.x; m = 1 / max(.35, t.dot(d1))
        rings.append([bm.verts.new(V(x + nx * o * m, y, z + nz * o * m)) for o, y in prof])
    m = len(prof)
    for i in range(n if closed else n - 1):
        a, b = rings[i], rings[(i + 1) % n]
        for j in range(m): bm.faces.new((a[j], a[(j + 1) % m], b[(j + 1) % m], b[j]))
    if cap and not closed: bm.faces.new(rings[0]); bm.faces.new(rings[-1][::-1])
    return from_bm(bm, mat, smooth=smooth, **k)


def rrect(w, h, r, n=5, cx=0, cy=0):
    out = []
    for sx, sy, a0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        for i in range(n + 1):
            a = math.radians(a0 + 90 * i / n)
            out.append((cx + sx * (w / 2 - r) + math.cos(a) * r, cy + sy * (h / 2 - r) + math.sin(a) * r))
    return out


def arc(cx, cz, r, a0, a1, n=40):
    return [(cx + math.cos(math.radians(a0 + (a1 - a0) * i / n)) * r, cz + math.sin(math.radians(a0 + (a1 - a0) * i / n)) * r) for i in range(n + 1)]


def plate(outlines, depth, mat, M, bevel=.0, res=2, smooth=30, grow=0, **k):
    """silhouettes 2D pleines (les trous sont détectés), épaisseur centrée, posées par la matrice M (plan XY -> Blender)"""
    cu = bpy.data.curves.new('p', 'CURVE'); cu.dimensions = '2D'; cu.fill_mode = 'BOTH'
    cu.extrude = max(depth / 2 - bevel, 1e-4); cu.bevel_depth = bevel; cu.bevel_resolution = res
    cu.offset = grow - bevel
    for o in outlines:
        sp = cu.splines.new('POLY'); sp.points.add(len(o) - 1); sp.use_cyclic_u = True
        for p, q in zip(sp.points, o): p.co = (q[0], q[1], 0, 1)
    ob = bpy.data.objects.new('tmp', cu); bpy.context.scene.collection.objects.link(ob)
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(ob); bpy.data.curves.remove(cu)
    bm = bmesh.new(); bm.from_mesh(me); bpy.data.meshes.remove(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    return from_bm(bm, mat, M, smooth=smooth, **k)


def wallM(axis, at, face=1):
    """plan vertical : axis 'x' = mur perpendiculaire à x (abscisse = z), 'z' = mur perpendiculaire à z (abscisse = x)"""
    if axis == 'z' and face < 0: return Matrix(((-1, 0, 0, 0), (0, 0, 1, -at), (0, 1, 0, 0), (0, 0, 0, 1)))   # lisible en regardant vers +z
    if axis == 'z': return Matrix(((1, 0, 0, 0), (0, 0, -1, -at), (0, 1, 0, 0), (0, 0, 0, 1)))
    return Matrix(((0, 0, 1, at), (-1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1)))


def arch_outline(uc, w, spring, y0=0, n=28, rise=1.0):
    r = w / 2
    return [(uc + r, y0)] + [(uc + r * math.cos(math.pi * i / n), spring + r * rise * math.sin(math.pi * i / n)) for i in range(n + 1)] + [(uc - r, y0)]


def arch_wall(axis, at, u0, u1, y0, y1, doors, t, mat, holes=(), bevel=.018, **k):
    """mur percé d'arches jusqu'au sol [(centre, largeur, naissance)] ; holes = autres ouvertures (contours)"""
    o = [(u0, y0)]
    for uc, w, sp in sorted(doors): o += arch_outline(uc, w, sp, y0)[::-1]
    o += [(u1, y0), (u1, y1), (u0, y1)]
    return plate([o, *holes], t, mat, wallM(axis, at), bevel=bevel, **k)


def quad(p, mat, uv=None, sub=(1, 1), smooth=None, **k):
    """quadrilatère (4 points du site, sens direct vu de face), subdivisible"""
    a, b, c, d = [V(*q) for q in p]; nx, ny = sub
    vs = [a.lerp(b, i / nx).lerp(d.lerp(c, i / nx), j / ny) for j in range(ny + 1) for i in range(nx + 1)]
    fs = [(j * (nx + 1) + i, j * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i) for j in range(ny) for i in range(nx)]
    me = bpy.data.meshes.new('q'); me.from_pydata(vs, [], fs); me.update()
    uvs = None
    if uv:
        g = lambda i, j: (uv[0] + (uv[2] - uv[0]) * i / nx, uv[1] + (uv[3] - uv[1]) * j / ny)
        uvs = [g(*q) for j in range(ny) for i in range(nx) for q in ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))]
    return finish(me, mat, smooth=smooth, uv=uvs, **k)


def floor(x0, x1, z0, z1, y, mat, sub=(1, 1), down=False, **k):
    p = [(x0, y, z1), (x1, y, z1), (x1, y, z0), (x0, y, z0)]
    return quad(p[::-1] if down else p, mat, sub=sub, **k)


def cards(items, mat='foliage', **k):
    """cartes de feuillage : [(origine, axe largeur, axe hauteur, colonne 0..2)], posées dans le repère du site"""
    vs, fs, uv = [], [], []
    for o, w, h, col in items:
        n = len(vs); o, w, h = Vector(o), Vector(w), Vector(h); bend = w.cross(h).normalized() * w.length * .16
        for j in range(3):
            for i in range(3):
                q = o + w * (i / 2 - .5) + h * (j / 2) + bend * ((i - 1) ** 2 + (j / 2) ** 2)
                vs.append(V(*q))
        for j in range(2):
            for i in range(2):
                fs.append((n + j * 3 + i, n + j * 3 + i + 1, n + j * 3 + i + 4, n + j * 3 + i + 3))
                uv += [((col + (i + a) / 2 * .98 + .01) / 3, (j + b) / 2) for a, b in ((0, 0), (1, 0), (1, 1), (0, 1))]
    me = bpy.data.meshes.new('cards'); me.from_pydata(vs, [], fs); me.update()
    return finish(me, mat, smooth=180, uv=uv, kind='vc', **k)


def bigleaf(items, mat='leaf', **k):
    """grandes feuilles modelées : [(base, direction, longueur, largeur, retombée)]"""
    bm = bmesh.new(); NL, NW = 14, 6
    for b, d, L, w, droop in items:
        p = Vector(b); d = Vector(d).normalized(); side = d.cross(Vector((0, 1, 0)))
        side = side.normalized() if side.length > .05 else Vector((1, 0, 0)); rows = []
        for i in range(NL + 1):
            q = i / NL; hw = w / 2 * (math.sin(math.pi * min(1, q * .93 + .05) ** .82)) ** .9
            up = side.cross(d).normalized(); rows.append([])
            for j in range(NW + 1):
                e = j / NW * 2 - 1
                rows[-1].append(bm.verts.new(V(*(p + side * hw * e + up * (abs(e) * hw * .34 + math.sin(q * 26) * .006 * abs(e))))))
            d = (d + Vector((0, -droop / NL, 0))).normalized(); p = p + d * L / NL
        for i in range(NL):
            for j in range(NW): bm.faces.new((rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i + 1][j]))
    me = bpy.data.meshes.new('leaf'); bm.normal_update(); bm.to_mesh(me); bm.free()
    return finish(me, mat, smooth=180, kind='vc', **k)


# ---------------------------------------------------------------- logo : tracés SVG -> silhouettes
def svg_paths(file, tol=6):
    out = []
    for m in re.finditer(r'<path fill="([^"]+)"[^>]* d="([^"]+)"', open(file).read()):
        subs, cur, pen = [], [], (0, 0)
        for cmd, args in re.findall(r'([MLCZ])([^MLCZ]*)', m.group(2)):
            a = [float(v) for v in re.findall(r'-?\d*\.?\d+', args)]
            if cmd == 'M': cur = [(a[0], a[1])]; pen = cur[0]; a = a[2:]; cmd = 'L'
            if cmd == 'L':
                for i in range(0, len(a), 2): pen = (a[i], a[i + 1]); cur.append(pen)
            elif cmd == 'C':
                for i in range(0, len(a), 6):
                    p0, p1, p2, p3 = pen, a[i:i + 2], a[i + 2:i + 4], a[i + 4:i + 6]
                    for t in (.5, 1): cur.append(tuple((1 - t) ** 3 * p0[c] + 3 * (1 - t) ** 2 * t * p1[c] + 3 * (1 - t) * t * t * p2[c] + t ** 3 * p3[c] for c in (0, 1)))
                    pen = tuple(p3)
            elif cmd == 'Z' and len(cur) > 2: subs.append(cur); cur = []
        out.append((m.group(1), subs))
    return out


def simplify(o, eps):
    """allège un contour (Douglas-Peucker)"""
    def dp(p):
        if len(p) < 3: return p
        a, b = np.array(p[0]), np.array(p[-1]); ab = b - a; L = np.hypot(*ab)
        q = np.array(p) - a
        d = np.abs(q[:, 0] * ab[1] - q[:, 1] * ab[0]) / L if L > 1e-9 else np.hypot(q[:, 0], q[:, 1])
        i = int(d.argmax())
        return dp(p[:i + 1])[:-1] + dp(p[i:]) if d[i] > eps else [p[0], p[-1]]
    if math.dist(o[0], o[-1]) < 1e-6: o = o[:-1]
    h = len(o) // 2
    return dp(o[:h + 1])[:-1] + dp(o[h:] + [o[0]])[:-1]


def logo(subs, box_, size, eps=.35):
    """recentre des contours SVG sur leur boîte (x0, y0, x1, y1) et les met à la hauteur voulue"""
    x0, y0, x1, y1 = box_; k = size / (y1 - y0)
    return [[((x - (x0 + x1) / 2) * k, -(y - (y0 + y1) / 2) * k) for x, y in simplify(s, eps)] for s in subs]


FONTS = {}
def text(s, size, mat, M, depth=.01, spacing=0, bevel=0, face='MLS_FONT', **k):
    """mots gravés : contours lus directement dans la police du site (fontTools), hauteur de capitale = size, centrés"""
    from fontTools.ttLib import TTFont
    from fontTools.pens.recordingPen import DecomposingRecordingPen
    if face not in FONTS: FONTS[face] = TTFont(os.environ[face])
    FONT = FONTS[face]
    gs, cmap, cap = FONT.getGlyphSet(), FONT.getBestCmap(), FONT['OS/2'].sCapHeight; k_ = size / cap; x = 0; out = []
    for ch in s:
        g = gs[cmap[ord(ch)]]; pen = DecomposingRecordingPen(gs); g.draw(pen); cur = []
        for op, a in pen.value:
            if op == 'moveTo': cur = [a[0]]
            elif op == 'lineTo': cur.append(a[0])
            elif op == 'qCurveTo':
                pts = list(a); p0 = cur[-1]
                for i, c in enumerate(pts[:-1]):
                    e = pts[-1] if i == len(pts) - 2 else ((c[0] + pts[i + 1][0]) / 2, (c[1] + pts[i + 1][1]) / 2)
                    for t in (.33, .66, 1): cur.append(tuple((1 - t) ** 2 * p0[q] + 2 * (1 - t) * t * c[q] + t * t * e[q] for q in (0, 1)))
                    p0 = e
            elif op in ('closePath', 'endPath') and len(cur) > 2:
                if math.dist(cur[0], cur[-1]) < 1: cur = cur[:-1]
                out.append([((px + x) * k_, (py - cap / 2) * k_) for px, py in cur])
        x += g.width + spacing * cap
    w = (x - spacing * cap) * k_
    return plate([[(px - w / 2, py) for px, py in o] for o in out], depth, mat, M, bevel=bevel, **k)
