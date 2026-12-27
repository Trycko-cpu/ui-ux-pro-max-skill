"""Cuisson de la lumière (Cycles) et export des maillages.
- architecture ('lm') : carte de lumière par zone, débruitée (OIDN)
- mobilier, plantes, lames ('vc') : lumière par sommet
- sources visibles ('emit') : pas de lumière
Sortie : raw_<zone>.npz + lm_<zone>.npy ; pack.mjs et encode_light.py en font les fichiers du site."""
import bpy, bmesh, math, os, time
import numpy as np
from kit import OBJS
from oidn import denoise

SIZE = {'hall': 2048, 'pool': 1024, 'salon': 1536, 'terrasse': 1024}
CUT = ('foliage', 'leaf')


def select(o):
    for q in bpy.context.selected_objects: q.select_set(False)
    o.select_set(True); bpy.context.view_layer.objects.active = o


def join(objs, name):
    for i, o in enumerate(objs):
        a = o.data.attributes.new('oid', 'INT', 'FACE'); a.data.foreach_set('value', np.full(len(o.data.polygons), i, np.int32))
        if not o.data.uv_layers: o.data.uv_layers.new(name='uv')
    for q in bpy.context.selected_objects: q.select_set(False)
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]; bpy.ops.object.join(); j = bpy.context.view_layer.objects.active; j.name = name
    return j


def arrays(o, meta, light=None, lm=False):
    me = o.data; me.calc_loop_triangles(); nl = len(me.loops)
    co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    lv = np.empty(nl, np.int32); me.loops.foreach_get('vertex_index', lv)
    n = np.empty(nl * 3, np.float32); me.corner_normals.foreach_get('vector', n); n = n.reshape(-1, 3)
    tri = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('loops', tri)
    tp = np.empty(len(me.loop_triangles), np.int32); me.loop_triangles.foreach_get('polygon_index', tp)
    oid = np.empty(len(me.polygons), np.int32); me.attributes['oid'].data.foreach_get('value', oid)
    get = lambda nme: (lambda b: (me.uv_layers[nme].data.foreach_get('uv', b), b.reshape(-1, 2))[1])(np.empty(nl * 2, np.float32))
    p = co[lv]
    return dict(pos=np.stack([p[:, 0], p[:, 2], -p[:, 1]], -1), nrm=np.stack([n[:, 0], n[:, 2], -n[:, 1]], -1), tri=tri.reshape(-1, 3), toid=oid[tp],
                uv=get('uv'), uv1=get('lm') if lm else np.zeros((nl, 2), np.float32), light=light if light is not None else np.zeros((nl, 3), np.float32), meta=np.array(meta, dtype=object))


def bake_vertex(o, spp):
    me = o.data; a = me.color_attributes.new(name='light', type='FLOAT_COLOR', domain='CORNER'); me.color_attributes.active_color = a
    select(o); bpy.context.scene.cycles.samples = spp
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, target='VERTEX_COLORS')
    c = np.empty(len(me.loops) * 4, np.float32); me.color_attributes['light'].data.foreach_get('color', c); return c.reshape(-1, 4)[:, :3].copy()


def run(out, zone, spp=36, vspp=96):
    os.makedirs(out, exist_ok=True); t0 = time.time(); sc = bpy.context.scene; sc.cycles.use_adaptive_sampling = False; sc.cycles.use_denoising = False
    for m in bpy.data.materials:                      # les métaux reçoivent aussi une lumière (occlusion de leurs reflets)
        for n in m.node_tree.nodes if m.node_tree else []:
            if n.type == 'BSDF_PRINCIPLED': n.inputs['Metallic'].default_value = 0; n.inputs['Specular IOR Level'].default_value = .25
    mine = [o for o in OBJS if o['zone'] == zone]; res = {}
    meta = lambda L: [(o['mat'], o['group'], o['uvrot'], [round(v, 3) for v in _box(o)]) for o in L]
    VC = [o for o in mine if o['kind'] == 'vc' and o['mat'] not in CUT]; F = [o for o in mine if o['kind'] == 'vc' and o['mat'] in CUT]; A = [o for o in mine if o['kind'] == 'lm']
    # sources visibles
    E = [o for o in mine if o['kind'] == 'emit']; me_ = meta(E); emit_copy = []
    for o in E: q = o.copy(); q.data = o.data.copy(); sc.collection.objects.link(q); q.hide_render = True; emit_copy.append(q)
    if E: res['emit'] = arrays(join(emit_copy, 'emit'), me_)
    # mobilier
    if VC:
        mv = meta(VC); j = join(VC, 'vc'); L = bake_vertex(j, vspp); res['vc'] = arrays(j, mv, L); print(zone, 'sommets', len(L), round(time.time() - t0), 's', flush=True)
    if os.environ.get('MLS_MOBILIER'):   # retouche rapide : seul le mobilier est recalculé, le reste de la cuisson précédente est gardé
        f = os.path.join(out, f'raw_{zone}.npz'); old = {k: v for k, v in np.load(f, allow_pickle=True).items() if not k.startswith('vc__')}
        np.savez(f, **old, **{f'vc__{a}': v for a, v in res['vc'].items()}); print(zone, 'mobilier seul', round(time.time() - t0), 's', flush=True); return
    if F:   # feuillages : double décalé, éclairé des deux côtés, qui ne fait pas d'ombre
        mf = meta(F); cp = []
        for o in F: q = o.copy(); q.data = o.data.copy(); sc.collection.objects.link(q); cp.append(q)
        j = join(cp, 'feuilles'); w = bpy.data.materials.new('blanc'); w.use_nodes = True; w.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.5, .5, .5, 1); w.node_tree.nodes['Principled BSDF'].inputs['Specular IOR Level'].default_value = 0
        j.data.materials.clear(); j.data.materials.append(w)
        for a in ('visible_camera', 'visible_diffuse', 'visible_glossy', 'visible_transmission', 'visible_shadow'): setattr(j, a, False)
        base = arrays(j, mf); acc = 0
        co = np.empty(len(j.data.vertices) * 3, np.float32); j.data.vertices.foreach_get('co', co); vn = np.empty_like(co); j.data.vertices.foreach_get('normal', vn)
        for s in (1, -1):
            q = j.copy(); q.data = j.data.copy(); sc.collection.objects.link(q); q.data.vertices.foreach_set('co', co + vn * .012 * s)
            if s < 0: lv0 = _lv(q.data); q.data.flip_normals(); lv1 = _lv(q.data)
            q.data.update(); L = bake_vertex(q, vspp // 2)
            if s < 0:    # l'ordre des coins change au retournement : on repasse par les sommets
                S = np.zeros((len(q.data.vertices), 3), np.float32); C = np.zeros(len(q.data.vertices)); np.add.at(S, lv1, L); np.add.at(C, lv1, 1); L = (S / np.maximum(C, 1)[:, None])[lv0]
            acc = acc + L * (.62 if s > 0 else .38); bpy.data.objects.remove(q)
        base['light'] = acc; res['cut'] = base; j.hide_render = True; print(zone, 'feuilles', len(acc), round(time.time() - t0), 's', flush=True)
    # architecture
    if A:
        ma = meta(A); j = join(A, 'lm'); uv = j.data.uv_layers.new(name='lm'); j.data.uv_layers.active = uv; uv.active_render = False; select(j)
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0, area_weight=0, scale_to_bounds=False)
        bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(margin=2.5 / SIZE[zone], margin_method='FRACTION', rotate=True, scale=True); bpy.ops.object.mode_set(mode='OBJECT')
        N = SIZE[zone]; im = bpy.data.images.new('lm', N, N, alpha=True, float_buffer=True); im.colorspace_settings.name = 'Non-Color'
        for m in j.data.materials:
            n = m.node_tree.nodes.new('ShaderNodeTexImage'); n.image = im; m.node_tree.nodes.active = n
        sc.cycles.samples = spp; select(j); print(zone, 'dépliage', round(time.time() - t0), 's', flush=True)
        bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, margin=3, use_clear=True)
        px = np.empty(N * N * 4, np.float32); im.pixels.foreach_get(px); px = px.reshape(N, N, 4)
        np.save(os.path.join(out, f'brut_{zone}.npy'), px); px[..., :3] = denoise(px[..., :3]); np.save(os.path.join(out, f'lm_{zone}.npy'), px)
        res['lm'] = arrays(j, ma, lm=True); print(zone, 'carte', N, round(time.time() - t0), 's', flush=True)
    np.savez(os.path.join(out, f'raw_{zone}.npz'), **{f'{k}__{a}': v for k, d in res.items() for a, v in d.items()}); print(zone, 'fini', round(time.time() - t0), 's', flush=True)


def _lv(me):
    a = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', a); return a


def _box(o):
    c = np.empty(len(o.data.vertices) * 3, np.float32); o.data.vertices.foreach_get('co', c); c = c.reshape(-1, 3); d = c.max(0) - c.min(0); return (float(d[0]), float(d[2]), float(d[1]))
