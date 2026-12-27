"""Dauphin MyLizaSwim : part d'un maillage brut (GLB), le nettoie, le rend symétrique, l'allège,
calcule son occlusion et l'écrit au format du site.

  python blender/dolphin_mesh.py source.glb assets/models/dolphin.bin [apercu.png]

Repère de sortie : nez vers +x, dos vers +y, longueur 1. Format : 'MLSD' | u32 sommets | u32 indices |
f32 échelle | i16 position×3 | i8 normale×3 + occlusion | u16 indices.
"""
import struct
import sys

import bpy
import bmesh  # après bpy : le module vient avec lui
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

SRC, OUT = sys.argv[1], sys.argv[2]
PREVIEW = sys.argv[3] if len(sys.argv) > 3 else None
TRIS = 26000

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
ob = next(o for o in bpy.data.objects if o.type == 'MESH')
bpy.context.view_layer.objects.active = ob
ob.select_set(True)
bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

bm = bmesh.new()
bm.from_mesh(ob.data)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
# on ne garde que le corps : les îlots parasites du maillage généré partent
seen, best = set(), []
bm.verts.ensure_lookup_table()
for v in bm.verts:
    if v in seen:
        continue
    stack, isle = [v], []
    seen.add(v)
    while stack:
        a = stack.pop()
        isle.append(a)
        for e in a.link_edges:
            b = e.other_vert(a)
            if b not in seen:
                seen.add(b)
                stack.append(b)
    if len(isle) > len(best):
        best = isle
keep = set(best)
bmesh.ops.delete(bm, geom=[v for v in bm.verts if v not in keep], context='VERTS')
bm.to_mesh(ob.data)
bm.free()
print('corps', len(ob.data.vertices), 'sommets')


def verts():
    a = np.empty(len(ob.data.vertices) * 3, np.float32)
    ob.data.vertices.foreach_get('co', a)
    return a.reshape(-1, 3)


def setverts(a):
    ob.data.vertices.foreach_set('co', a.astype(np.float32).ravel())
    ob.data.update()


P = verts()
print('boite', P.min(0), P.max(0))

mod = ob.modifiers.new('d', 'DECIMATE')
mod.ratio = min(1, TRIS * 1.6 / len(ob.data.polygons))
bpy.ops.object.modifier_apply(modifier='d')
P = verts()

# repère : grand axe = longueur ; le dos est du côté de l'aileron ; le nez du côté le plus épais
ext = P.max(0) - P.min(0)
L = int(np.argmax(ext))
others = [i for i in range(3) if i != L]
# plan de symétrie : l'axe pour lequel le miroir ressemble le plus à l'original
from scipy.spatial import cKDTree
tree = cKDTree(P)
score = {}
for a in others:
    c = np.median(P[:, a])
    Q = P.copy()
    Q[:, a] = 2 * c - Q[:, a]
    score[a] = np.mean(tree.query(Q[::7])[0])
W = min(score, key=score.get)
U = next(i for i in others if i != W)
print('axes long/large/haut', L, W, U, score)
A = np.stack([P[:, L], P[:, U], P[:, W]], 1)
A -= (A.max(0) + A.min(0)) / 2
# nez : à l'opposé de la caudale, l'extrémité la plus large
wide = [np.ptp(A[A[:, 0] * e > .42][:, 2]) for e in (-1, 1)]
if wide[1] > wide[0]:
    A[:, 0] *= -1
# dos : l'aileron est une pointe fine au milieu du corps, loin de l'axe
mid = A[np.abs(A[:, 0]) < .12]
if abs(np.percentile(mid[:, 1], .5) - np.median(mid[:, 1])) > abs(np.percentile(mid[:, 1], 99.5) - np.median(mid[:, 1])):
    A[:, 1] *= -1
A /= A[:, 0].max() - A[:, 0].min()


def smoothing(A, n):
    """efface les petites bosses des flancs sans toucher au visage ni affiner les nageoires"""
    e = np.empty(len(ob.data.edges) * 2, np.int32)
    ob.data.edges.foreach_get('vertices', e)
    e = e.reshape(-1, 2)
    deg = np.bincount(e.ravel(), minlength=len(A))[:, None]
    w = np.clip((.27 - A[:, :1]) / .10, .06, 1)
    for _ in range(n):
        for k in (.55, -.565):
            m = np.zeros_like(A)
            np.add.at(m, e[:, 0], A[e[:, 1]])
            np.add.at(m, e[:, 1], A[e[:, 0]])
            A = A + k * w * (m / np.maximum(deg, 1) - A)
    return A


def straighten(A, start=.02, deg=30):
    """redresse la queue : la nage est ajoutée par le site, le modèle doit être au repos"""
    yc = float(np.median(A[np.abs(A[:, 0] - start) < .05][:, 1]))
    s = np.linspace(0, .7, 400)
    th = np.radians(deg) * np.clip(s / .42, 0, 1) ** 1.2
    cx, cy = np.cumsum(-np.cos(th)) * (s[1] - s[0]), np.cumsum(np.sin(th)) * (s[1] - s[0])
    t = np.clip(start - A[:, 0], 0, None)
    a, x, y = (np.interp(t, s, v) for v in (th, cx, cy))
    B, d, m = A.copy(), A[:, 1] - yc, t > 0
    B[m, 0] = (start + x + d * np.sin(a))[m]
    B[m, 1] = (yc + y + d * np.cos(a))[m]
    return B


A = straighten(smoothing(A, 26))
setverts(A)

bm = bmesh.new()
bm.from_mesh(ob.data)
# miroir exact : on garde le côté le plus détaillé et on le recopie
z0 = float(np.median(A[np.abs(A[:, 0] - .1) < .1][:, 2]))
bmesh.ops.translate(bm, verts=bm.verts, vec=(0, 0, -z0))
n0 = sum(1 for v in bm.verts if v.co.z > 0)
side = 1 if n0 > len(bm.verts) / 2 else -1
bmesh.ops.symmetrize(bm, input=bm.verts[:] + bm.edges[:] + bm.faces[:], direction='Z' if side > 0 else '-Z', dist=.0008)
bmesh.ops.smooth_vert(bm, verts=bm.verts, factor=.35, use_axis_x=True, use_axis_y=True, use_axis_z=True)
bmesh.ops.triangulate(bm, faces=bm.faces)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
bm.to_mesh(ob.data)
bm.free()
if len(ob.data.polygons) > TRIS:
    mod = ob.modifiers.new('d', 'DECIMATE')
    mod.ratio = TRIS / len(ob.data.polygons)
    mod.use_symmetry, mod.symmetry_axis = True, 'Z'
    bpy.ops.object.modifier_apply(modifier='d')

bm = bmesh.new()
bm.from_mesh(ob.data)
bmesh.ops.triangulate(bm, faces=bm.faces)
if bm.calc_volume(signed=True) < 0:
    bmesh.ops.reverse_faces(bm, faces=bm.faces)
bm.normal_update()
bm.verts.ensure_lookup_table()
bm.faces.ensure_lookup_table()
tree = BVHTree.FromBMesh(bm)
rng = np.random.default_rng(4)
dirs = rng.normal(size=(96, 3))
dirs /= np.linalg.norm(dirs, axis=1, keepdims=True)
co, no, ao = [], [], []
for v in bm.verts:
    n = v.normal
    hit = tot = 0
    for d in dirs:
        k = d[0] * n.x + d[1] * n.y + d[2] * n.z
        if k <= .05:
            continue
        tot += k
        h = tree.ray_cast(v.co + n * .0025, Vector(d), .16)
        if h[0] is not None:
            hit += k * (1 - h[3] / .16)
    co.append(v.co[:])
    no.append(n[:])
    ao.append(1 - hit / max(tot, 1e-6))
idx = np.array([[v.index for v in f.verts] for f in bm.faces], np.uint16)
co, no, ao = np.array(co, np.float32), np.array(no, np.float32), np.array(ao, np.float32)
co[:, 0] -= (co[:, 0].max() + co[:, 0].min()) / 2
co /= co[:, 0].max() - co[:, 0].min()
# le corps nage autour de son axe : y = 0 au milieu du tronc
trunk = co[np.abs(co[:, 0]) < .3]
co[:, 1] -= (np.percentile(trunk[:, 1], 80) + np.percentile(trunk[:, 1], 5)) / 2
k = float(np.abs(co).max())
with open(OUT, 'wb') as f:
    f.write(b'MLSD' + struct.pack('<IIf', len(co), idx.size, k))
    f.write(np.round(co / k * 32767).astype('<i2').tobytes())
    f.write(np.concatenate([np.round(no * 127), np.clip(np.round(ao * 127), 1, 127)[:, None]], 1).astype('i1').tobytes())
    f.write(idx.astype('<u2').tobytes())
print('écrit', len(co), 'sommets', len(idx), 'triangles, ao', ao.min(), ao.mean(), 'boite', co.min(0), co.max(0))

if PREVIEW:
    bm.to_mesh(ob.data)
    ob.data.materials.clear()
    m = bpy.data.materials.new('m')
    m.use_nodes = True
    m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.12, .16, .55, 1)
    m.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = .25
    ob.data.materials.append(m)
    for p in ob.data.polygons:
        p.use_smooth = True
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.samples = 24
    s.cycles.use_denoising = False
    s.render.resolution_x, s.render.resolution_y = 900, 420
    w = bpy.data.worlds.new('w')
    s.world = w
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (.7, .75, .85, 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = .5
    l = bpy.data.objects.new('l', bpy.data.lights.new('l', 'AREA'))
    l.data.energy, l.data.size = 40, 1
    s.collection.objects.link(l)
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c'))
    s.collection.objects.link(cam)
    s.camera = cam
    cam.data.lens = 50
    for i, (p, lp) in enumerate([((.2, .1, 2.0), (.5, 1.6, 1)), ((1.5, .45, 1.1), (1.5, 1.4, .3)), ((.95, .35, 1.2), (1.2, 1.4, .3)), ((.36, .02, .6), (.8, 1.2, .8))]):
        l.location = lp
        l.rotation_euler = (-Vector(lp)).to_track_quat('-Z', 'Y').to_euler()
        cam.location = p
        tgt = Vector((.36, .02, 0)) if i == 3 else Vector((0, 0, 0))
        # le haut du site est +y
        f = (tgt - Vector(p)).normalized()
        up = Vector((0, 1, 0)) if abs(f.y) < .9 else Vector((1, 0, 0))
        r = f.cross(up).normalized()
        u = r.cross(f)
        from mathutils import Matrix
        cam.matrix_world = Matrix(((r.x, u.x, -f.x, p[0]), (r.y, u.y, -f.y, p[1]), (r.z, u.z, -f.z, p[2]), (0, 0, 0, 1)))
        if i == 3:      # tête à l'échelle, pour placer l'œil : 0,3 m de large
            cam.data.type, cam.data.ortho_scale = 'ORTHO', .3
        s.render.filepath = f'{PREVIEW}_{i}.png'
        bpy.ops.render.render(write_still=True)
