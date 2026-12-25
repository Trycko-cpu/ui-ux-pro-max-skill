"""Assemble le lieu, l'aperçoit, le cuit et l'exporte.

  python build.py stats
  python build.py preview <dossier> [étapes,séparées] [largeur] [échantillons]
  python build.py bake <dossier> <zone>            (hall, pool, salon, terrasse)
Variables : MLS_FONT = police TTF des chiffres et mots gravés.
"""
import sys, os, json, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
bpy.ops.wm.read_factory_settings(use_empty=True)
import scene as SC
from kit import *

TEX = os.path.join(SC.ROOT, 'assets/tex')
lin = lambda h: tuple((c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4) for c in (int(h.lstrip('#')[i:i + 2], 16) / 255 for i in (0, 2, 4)))

# couleur (teinte multipliée si une image est donnée), rugosité, métal, image, relief, taille d'une tuile en m, lumière émise
M = dict
MATS = {
    'limestone': M(c='#FFF1E0', r=.3, map='limestone', n='limestone-n', s=2.2),
    'paving': M(c='#FFEAD4', r=.5, map='limestone', n='limestone-n', s=2.2),
    'travertine': M(c='#E9EDFA', r=.55, map='travertine', n='travertine-n', s=1.9),
    'zellige': M(c='#FFFFFF', r=.16, map='zellige', n='zellige-n', s=1.0),
    'zellige_deep': M(c='#FFFFFF', r=.16, map='zellige', n='zellige-n', s=.8),
    'zellige_plain': M(c='#2A35D8', r=.18),
    'mosaic_light': M(c='#C9C3F2', r=.25, n='zellige-n', s=.4), 'mosaic_orange': M(c='#D4713D', r=.25), 'mosaic_deep': M(c='#1B22A0', r=.25),
    'walnut': M(c='#FFE9D4', r=.42, map='walnut', n='walnut-n', s=1.1),
    'plaster': M(c='#D8CBBB', r=.92), 'plaster_warm': M(c='#C9B49C', r=.92), 'plaster_blue': M(c='#5A62C8', r=.92), 'plaster_dark': M(c='#3A2C24', r=.9),
    'brass': M(c='#C9964E', r=.24, m=1), 'bronze': M(c='#5C4330', r=.36, m=1), 'steel': M(c='#C9CCD6', r=.16, m=1), 'orange_metal': M(c='#D4713D', r=.3, m=1),
    'ceramic': M(c='#E9DECF', r=.35), 'ceramic_dark': M(c='#4A3429', r=.4), 'orange_matte': M(c='#C4632F', r=.6), 'amber_glass': M(c='#A2561B', r=.08), 'amber': M(c='#E3A24B', r=.4),
    'orange': M(c='#D4713D', r=.5), 'blue': M(c='#2F39DA', r=.45), 'cream': M(c='#EFE4D4', r=.55), 'ink': M(c='#14121C', r=.35), 'char': M(c='#241B17', r=.9),
    'linen': M(c='#DCCDB9', r=.95, n='boucle-n', s=.10), 'boucle': M(c='#E8DCCB', r=.98, n='boucle-n', s=.22),
    'velvet_blue': M(c='#2A34B8', r=.8, n='boucle-n', s=.06, sheen='#8C96FF'),
    'terry_white': M(c='#F3ECE2', r=1, n='boucle-n', s=.09), 'terry_blue': M(c='#2F39DA', r=1, n='boucle-n', s=.09, sheen='#7C88FF'), 'terry_orange': M(c='#D4713D', r=1, n='boucle-n', s=.09, sheen='#FFB48A'),
    'rug': M(c='#CDBBA5', r=1, n='boucle-n', s=.35), 'rug_out': M(c='#B9A48C', r=1, n='boucle-n', s=.35), 'rope': M(c='#E6D9C6', r=.9), 'voile': M(c='#F2E6D6', r=.95, two=1),
    'lawn': M(c='#2F3A20', r=1), 'soil': M(c='#2A1D15', r=1), 'bark': M(c='#5E4C3B', r=.95), 'stem': M(c='#47602F', r=.7), 'leaf': M(c='#2F5A2C', r=.45, two=1), 'foliage': M(c='#FFFFFF', r=.8, map='foliage', cut=1, two=1),
    # lumières visibles
    'lamp_warm': M(c='#FFD2A0', e=9), 'lamp_pool': M(c='#C6D4FF', e=8), 'led_warm': M(c='#FFB868', e=7), 'led_ice': M(c='#8FA4FF', e=5), 'globe': M(c='#FFDDB4', e=3.2), 'shade': M(c='#FFC88E', e=2.0),
    'neon': M(c='#FF8A3D', e=7), 'flame': M(c='#FFB45E', e=14), 'onyx': M(c='#FFFFFF', map='onyx', e=1.25), 'opal': M(c='#FFE4C4', e=3.4), 'sky_slit': M(c='#5B6FE0', e=.9),
}


def img(n, color=True):
    p = os.path.join(TEX, n + '.webp'); im = bpy.data.images.load(p, check_existing=True)
    if not color: im.colorspace_settings.name = 'Non-Color'
    return im


def cycles_mat(name):
    if name in bpy.data.materials: return bpy.data.materials[name]
    d = MATS[name]; m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; N, L = nt.nodes, nt.links; N.clear()
    out = N.new('ShaderNodeOutputMaterial'); col = lin(d['c'])
    def tex(n, color=True, uv=False):
        t = N.new('ShaderNodeTexImage'); t.image = img(n, color); co = N.new('ShaderNodeTexCoord')
        if uv: L.new(co.outputs['UV'], t.inputs[0]); return t
        t.projection = 'BOX'; mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1 / d['s'],) * 3
        L.new(co.outputs['Object'], mp.inputs[0]); L.new(mp.outputs[0], t.inputs[0]); return t
    if 'e' in d:
        e = N.new('ShaderNodeEmission'); e.inputs[0].default_value = (*col, 1); e.inputs[1].default_value = d['e']
        if d.get('map'): L.new(tex(d['map'], uv=True).outputs[0], e.inputs[0])
        L.new(e.outputs[0], out.inputs[0]); m['emit'] = 1; return m
    p = N.new('ShaderNodeBsdfPrincipled'); p.inputs['Base Color'].default_value = (*col, 1); p.inputs['Roughness'].default_value = d['r']; p.inputs['Metallic'].default_value = d.get('m', 0)
    if d.get('sheen'): p.inputs['Sheen Weight'].default_value = .5; p.inputs['Sheen Tint'].default_value = (*lin(d['sheen']), 1)
    if d.get('map'):
        t = tex(d['map'], uv=bool(d.get('cut'))); mx = N.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs[0].default_value = 1
        L.new(t.outputs[0], mx.inputs[6]); mx.inputs[7].default_value = (*col, 1); L.new(mx.outputs[2], p.inputs['Base Color'])
        if d.get('cut'): L.new(t.outputs[1], p.inputs['Alpha'])
    if d.get('n') and not d.get('cut'):
        t = tex(d['n'], False); b = N.new('ShaderNodeBump'); b.inputs['Strength'].default_value = 0; L.new(t.outputs[0], b.inputs['Height'])
    if d.get('two'):
        tr = N.new('ShaderNodeBsdfTranslucent'); tr.inputs[0].default_value = (*(min(1, c * 1.3) for c in col), 1); ad = N.new('ShaderNodeMixShader'); ad.inputs[0].default_value = .35
        if d.get('map'): L.new(p.inputs['Base Color'].links[0].from_socket, tr.inputs[0])
        L.new(p.outputs[0], ad.inputs[1]); L.new(tr.outputs[0], ad.inputs[2]); src = ad.outputs[0]
        if d.get('cut'):
            tp = N.new('ShaderNodeBsdfTransparent'); mm = N.new('ShaderNodeMixShader'); L.new(t.outputs[1], mm.inputs[0]); L.new(tp.outputs[0], mm.inputs[1]); L.new(src, mm.inputs[2]); src = mm.outputs[0]; p.inputs['Alpha'].default_value = 1
            for l in list(p.inputs['Alpha'].links): L.remove(l)
        L.new(src, out.inputs[0]); return m
    L.new(p.outputs[0], out.inputs[0]); return m


def sky_equirect():
    """panorama du couchant : l'image couvre 200° d'azimut autour de -z, au-dessus de l'horizon"""
    from PIL import Image
    s = np.asarray(Image.open(os.path.join(TEX, 'sky.webp')).convert('RGB'), np.float32) / 255; s = np.where(s <= .04045, s / 12.92, ((s + .055) / 1.055) ** 2.4)
    W, H = 512, 256; az = (np.arange(W) + .5) / W * TAU - math.pi; el = (np.arange(H) + .5) / H * math.pi - math.pi / 2; out = np.zeros((H, W, 4), np.float32); out[..., 3] = 1
    u = np.abs(((az / math.radians(200)) + .5 + 1) % 2 - 1); v = np.clip(1 - (el + .03) / math.radians(72), 0, .985)
    out[..., :3] = s[(v[:, None] * (s.shape[0] - 1)).astype(int), (u[None] * (s.shape[1] - 1)).astype(int)]
    out[el < -.03, :, :3] = (.012, .010, .012)
    im = bpy.data.images.new('sky', W, H, float_buffer=True); im.colorspace_settings.name = 'Linear Rec.709'; im.pixels.foreach_set(out.ravel()); return im


def setup():
    t = time.time(); SC.build(); sc = bpy.context.scene
    for o in OBJS:
        o.data.materials.clear(); m = cycles_mat(o['mat']); o.data.materials.append(m)
        if o['kind'] == 'emit' and o['mat'] in ('globe', 'shade', 'flame', 'lamp_warm', 'lamp_pool', 'onyx', 'sky_slit'): o.visible_shadow = False; o.visible_diffuse = False
    for l in SC.LIGHTS:
        d = bpy.data.lights.new('l', l['kind']); d.energy = l['power']; d.color = lin(l['color'])
        if l['kind'] == 'SPOT': d.spot_size = math.radians(l['size']); d.spot_blend = l['blend']; d.shadow_soft_size = l['r']
        elif l['kind'] == 'POINT': d.shadow_soft_size = l['r']
        else:
            d.shape = 'DISK' if l.get('disk') else 'RECTANGLE'; d.size = l['w']; d.size_y = l['h']; d.spread = math.radians(l.get('spread', 160))
        o = bpy.data.objects.new('l', d); sc.collection.objects.link(o); o.location = V(*l['p']); o['zone'] = l['zone']
        if l['to']:
            z = -(V(*l['to']) - V(*l['p'])).normalized()
            if l['kind'] == 'AREA':   # la grande dimension suit son axe naturel
                yax = Vector((0, 1, 0)) if abs(z.y) < .9 else Vector((0, 0, 1)); x = yax.cross(z).normalized(); y = z.cross(x)
                if abs(z.y) >= .9 or (abs(z.y) < .9 and l['h'] < l['w'] and abs(z.z) < .9): x = Vector((1, 0, 0)) if abs(z.y) >= .9 else x; y = z.cross(x)
                if abs(z.x) > .9 and l['h'] < 6: x, y = Vector((0, 1, 0)), z.cross(Vector((0, 1, 0)))
                if abs(z.x) > .9 and l['h'] >= 2: y = Vector((0, 1, 0)); x = y.cross(z)
                o.rotation_euler = Matrix((x, y, z)).transposed().to_euler()
            else: o.rotation_euler = z.to_track_quat('Z', 'Y').to_euler()
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; nt = w.node_tree; bg = nt.nodes['Background']; e = nt.nodes.new('ShaderNodeTexEnvironment'); e.image = sky_equirect()
    mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Rotation'].default_value = (0, 0, math.pi / 2); co = nt.nodes.new('ShaderNodeTexCoord')
    nt.links.new(co.outputs['Generated'], mp.inputs[0]); nt.links.new(mp.outputs[0], e.inputs[0]); nt.links.new(e.outputs[0], bg.inputs[0]); bg.inputs[1].default_value = .8
    sc.render.engine = 'CYCLES'; c = sc.cycles; c.device = 'CPU'; c.max_bounces = 6; c.diffuse_bounces = 4; c.glossy_bounces = 2; c.transparent_max_bounces = 12; c.transmission_bounces = 2
    c.caustics_reflective = c.caustics_refractive = False; c.sample_clamp_indirect = 6; c.use_light_tree = True
    print('scène en', round(time.time() - t, 1), 's,', len(OBJS), 'objets,', len(SC.LIGHTS), 'lumières', flush=True)


def stats():
    T = {}
    for o in OBJS:
        n = sum(len(p.vertices) - 2 for p in o.data.polygons); k = (o['zone'], o['kind']); T.setdefault(k, [0, 0, 0]); T[k][0] += n; T[k][1] += len(o.data.vertices); T[k][2] += 1
    for k, v in sorted(T.items()): print(k, v)
    print('total triangles', sum(v[0] for v in T.values()), 'sommets', sum(v[1] for v in T.values()))
    top = sorted(OBJS, key=lambda o: -len(o.data.vertices))[:14]; print([(o['mat'], o['zone'], len(o.data.vertices)) for o in top])


STN = {  # caméra, regard, focale verticale
    'accueil': ((1.6, 1.9, 13.3), (-.4, 1.2, 3), 46), 'methode': ((0, 1.75, 2.3), (0, 1.15, -14), 50), 'coach': ((1.2, 2.5, -3.2), (5, 1.6, -7.7), 46), 'nageurs': ((0, 1.5, -5.6), (0, .55, .9), 46),
    'premier-cours': ((-.7, -.9, -7), (-3.2, -.62, -3), 50), 'tarifs': ((2.4, 2, -9.2), (5, .55, -12.3), 46), 'avis': ((-1.2, 1.9, -14), (-4.7, 1.85, -19.9), 46), 'faq': ((1.4, 1.75, -15.4), (4.7, 1.45, -19.9), 46), 'reserver': ((.7, 1.7, -23.2), (-.6, .7, -31.5), 46),
}


def preview(out, names, w, spp):
    os.makedirs(out, exist_ok=True); sc = bpy.context.scene; r = sc.render; r.resolution_x = w; r.resolution_y = int(w * .625); r.resolution_percentage = 100
    c = sc.cycles; c.samples = spp; c.use_denoising = True; c.use_adaptive_sampling = True; c.adaptive_threshold = .08; r.use_persistent_data = True
    sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'; sc.view_settings.exposure = float(os.environ.get('EXPO', 0))
    m = bpy.data.materials.new('eau'); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); o = nt.nodes.new('ShaderNodeOutputMaterial'); mx = nt.nodes.new('ShaderNodeMixShader'); f = nt.nodes.new('ShaderNodeFresnel'); f.inputs[0].default_value = 1.33
    a = nt.nodes.new('ShaderNodeBsdfTransparent'); a.inputs[0].default_value = (.55, .68, .95, 1); g = nt.nodes.new('ShaderNodeBsdfGlossy'); g.inputs['Roughness'].default_value = .02
    no = nt.nodes.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value = 2.2; b = nt.nodes.new('ShaderNodeBump'); b.inputs['Strength'].default_value = .08; nt.links.new(no.outputs[0], b.inputs['Height']); nt.links.new(b.outputs[0], g.inputs['Normal'])
    nt.links.new(f.outputs[0], mx.inputs[0]); nt.links.new(a.outputs[0], mx.inputs[1]); nt.links.new(g.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], o.inputs[0])
    q = floor(-3.75, 3.75, -16, 0, -.14, 'steel'); q.data.materials.clear(); q.data.materials.append(m)
    cd = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cd); sc.collection.objects.link(co); sc.camera = co; cd.sensor_fit = 'VERTICAL'; cd.clip_start = .05
    if isinstance(names, dict): STN.update(names)
    for n in names:
        p, to, fov = STN[n]; q.hide_render = n == 'premier-cours'
        co.location = V(*p); co.rotation_euler = (V(*to) - V(*p)).to_track_quat('-Z', 'Y').to_euler(); cd.angle_y = math.radians(fov)
        t = time.time(); r.filepath = os.path.join(out, n + '.png'); bpy.ops.render.render(write_still=True); print(n, round(time.time() - t), 's', flush=True)


PROBES = {'salon': (0.4, 1.6, 9.6), 'hall': (0, 1.5, -7.0), 'terrasse': (0.6, 1.5, -27.4), 'pool': (0, -.9, -6.5)}


def probes(out, spp=48, w=1024):
    """panoramas de reflets, rendus une fois par Cycles (le site n'a pas à les calculer)"""
    os.makedirs(out, exist_ok=True); sc = bpy.context.scene; r = sc.render; r.resolution_x, r.resolution_y, r.resolution_percentage = w, w // 2, 100; sc.cycles.samples = spp; sc.cycles.use_denoising = True
    r.image_settings.file_format = 'OPEN_EXR'; r.image_settings.color_depth = '16'; r.image_settings.media_type = 'IMAGE' if hasattr(r.image_settings, 'media_type') else None
    cd = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cd); sc.collection.objects.link(co); sc.camera = co; cd.type = 'PANO'; cd.panorama_type = 'EQUIRECTANGULAR'; cd.clip_start = .05
    co.rotation_euler = (math.pi / 2, 0, 0)   # centre de l'image : -z du site
    for n, p in PROBES.items():
        co.location = V(*p); r.filepath = os.path.join(out, f'probe_{n}.exr'); t = time.time(); bpy.ops.render.render(write_still=True)
        im = bpy.data.images.load(r.filepath); a = np.empty(im.size[0] * im.size[1] * 4, np.float32); im.pixels.foreach_get(a); np.save(os.path.join(out, f'probe_{n}.npy'), a.reshape(im.size[1], im.size[0], 4)[..., :3]); print('panorama', n, round(time.time() - t), 's', flush=True)


if __name__ == '__main__':
    a = sys.argv[1:]; setup()
    if a[0] == 'stats': stats()
    elif a[0] == 'preview': preview(a[1], json.loads(a[2]) if a[2][0] == '{' else a[2].split(',') if a[2] != 'all' else list(STN), int(a[3]) if len(a) > 3 else 576, int(a[4]) if len(a) > 4 else 24)
    elif a[0] == 'bake':
        import bake as BK; BK.run(a[1], a[2], *map(int, a[3:]))
    elif a[0] == 'probes': probes(a[1])
