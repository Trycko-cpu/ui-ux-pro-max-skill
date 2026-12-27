"""Le lieu MyLizaSwim, modélisé dans Blender : salon, piscine, terrasse. Mètres, repère du site (x, y haut, z vers la caméra).
Le bassin va de z = 0 (plots) à z = -16. Salon z > 3,5 ; terrasse z < -20."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
import brand

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
LIGHTS = []   # (type, nom, zone, position, réglages)
PIVOT = {}    # objet cliquable -> point d'appui

BLUE, ORANGE = '#2F39DA', '#D4713D'
WARM, HONEY, NIGHT = '#FFE1C0', '#FFC38C', '#5566FF'


def light(kind, p, color, power, to=None, zone=None, **k): LIGHTS.append(dict(kind=kind, p=p, color=color, power=power, to=to, zone=zone or S['zone'], **k))
def spot(p, to, power, color=WARM, size=55, blend=.7, r=.06, **k): light('SPOT', p, color, power, to, size=size, blend=blend, r=r, **k)
def area(p, to, power, w, h, color=WARM, **k): light('AREA', p, color, power, to, w=w, h=h, **k)
def point(p, power, color=WARM, r=.08, **k): light('POINT', p, color, power, r=r, **k)


MARK = svg_paths(os.path.join(ROOT, 'assets/img/logo-mark.svg'))
FULL = svg_paths(os.path.join(ROOT, 'assets/img/logo-full.svg'))
MARK_BOX, WORD_BOX = (8, 16, 546, 554), (109, 612, 451, 740)


def logo_mark(M, size, disc='zellige_plain', ring='orange_metal', depth=.05):
    """la pastille au dauphin : disque bleu ajouré + anneau orange"""
    plate(logo(MARK[0][1], MARK_BOX, size, .8), depth, disc, M, bevel=.004)
    plate(logo(MARK[1][1], MARK_BOX, size, .8), depth * 1.5, ring, M, bevel=.003)


def logo_word(M, height, mat='brass', mat2='neon', depth=.04):
    """MYLIZA en lettres pleines, SWIM en néon (trait renforcé : le tracé d'origine est trop fin pour une enseigne)"""
    plate(logo(brand.myliza(), brand.BOX, height, .05), depth, mat, M, bevel=min(.004, height * .01))
    plate(logo(brand.swim(), brand.BOX, height, .05), depth, mat2, M, kind='emit' if mat2 == 'neon' else None)


# ================================================================== LA PISCINE
def hall():
    X, N, F, H = 9.0, 3.5, -20.0, 7.2
    # ---- sol en pierre, margelle adoucie, bassin en zellige
    for x0, x1, z0, z1, s in ((-X, -4.15, F, N, (3, 12)), (4.15, X, F, N, (3, 12)), (-4.15, 4.15, .4, N, (6, 3)), (-4.15, 4.15, F, -16.4, (6, 3))):
        floor(x0, x1, z0, z1, 0, 'limestone', sub=s)
    cop = [(-.40, .0), (-.40, .035), (-.385, .045), (.0, .045), (.03, .038), (.045, .02), (.045, -.03), (.0, -.05), (-.38, -.05)]
    sweep([(-3.75, 0), (3.75, 0), (3.75, -16), (-3.75, -16)][::-1], [(o, y) for o, y in cop], 'travertine', closed=True)
    with ctx(zone='pool'):
        W, L, D = 3.75, 16.0, -1.6
        floor(-W, W, -L, 0, D, 'zellige', sub=(6, 12))
        quad([(-W, D, -L), (W, D, -L), (W, 0, -L), (-W, 0, -L)], 'zellige', sub=(6, 2))
        quad([(W, D, 0), (-W, D, 0), (-W, 0, 0), (W, 0, 0)], 'zellige', sub=(6, 2))
        quad([(-W, D, 0), (-W, D, -L), (-W, 0, -L), (-W, 0, 0)], 'zellige', sub=(12, 2))
        quad([(W, D, -L), (W, D, 0), (W, 0, 0), (W, 0, -L)], 'zellige', sub=(12, 2))
        for x in (-2.5, 0, 2.5):   # lignes de fond en mosaïque claire
            floor(x - .12, x + .12, -14, -2, D + .004, 'mosaic_light', sub=(1, 8))
            for z in (-2, -14): floor(x - .5, x + .5, z - .12, z + .12, D + .0045, 'mosaic_light', sub=(3, 1))
            for z, s in ((-15.994, 1), (-.006, -1)):
                q = [(x - .12 * s, D + .35, z), (x + .12 * s, D + .35, z), (x + .12 * s, -.45, z), (x - .12 * s, -.45, z)]
                quad(q, 'mosaic_light', sub=(1, 3))
        # logo incrusté au fond, dans l'axe du bassin
        F0 = Matrix(((1, 0, 0, 0), (0, 1, 0, 8), (0, 0, 1, D + .006), (0, 0, 0, 1)))
        plate(logo(MARK[1][1], MARK_BOX, 2.0, .8), .004, 'mosaic_orange', F0)
        plate([[(math.cos(i / 64 * TAU) * .955, math.sin(i / 64 * TAU) * .955) for i in range(64)]], .003, 'mosaic_light', F0)
        plate(logo(MARK[0][1], MARK_BOX, 2.0, .8), .006, 'mosaic_deep', F0)
        # projecteurs immergés
        for z in (-2, -6, -10, -14):
            for s in (-1, 1):
                cyl((s * 3.74, -.72, z), .12, .03, 'steel', 24, rot=(0, 0, math.pi / 2), kind='vc')
                cyl((s * 3.725, -.72, z), .092, .02, 'lamp_pool', 24, rot=(0, 0, math.pi / 2), kind='emit')
                area((s * 3.68, -.72, z), (0, -1.05, z), 70, .3, .3, '#A9BCFF', spread=160)
        # matériel du premier cours, au fond
        ring = lambda x, z, m, a: lathe((x, D + .024, z), [(.085 + math.cos(t / 12 * TAU) * .022, math.sin(t / 12 * TAU) * .022) for t in range(13)], m, 32, (0, a, .0), smooth=180, kind='vc')
        for x, z, m, a in ((-1.42, -5.5, 'orange', .3), (-.98, -5.02, 'blue', 1.1), (-1.84, -4.86, 'cream', 2.2), (-1.3, -4.42, 'amber', .7), (-1.7, -5.25, 'blue', 2.8)): ring(x, z, m, a)
        for x, z, m in ((-.72, -4.66, 'orange'), (-.52, -4.91, 'blue'), (-.79, -5.12, 'amber')):
            cyl((x, D + .16, z), .02, .26, m, 14, kind='vc'); cyl((x, D + .016, z), .05, .03, 'ink', 18, kind='vc')
    # liseré lumineux sous la margelle
    for a, b in (((-3.70, 0), (3.70, 0)), ((-3.70, -16), (3.70, -16)), ((-3.70, 0), (-3.70, -16)), ((3.70, 0), (3.70, -16))):
        dx, dz = abs(b[0] - a[0]), abs(b[1] - a[1]); s = lambda v, lim: v
        x, z = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
        if dx: z += -.012 if z > -1 else .012
        else: x += .012 if x < 0 else -.012
        box((x, -.06, z), (max(dx, .012), .014, max(dz, .012)), 'led_ice', bevel=0, kind='emit')
    # ---- arcades en travertin, de part et d'autre du bassin
    bays = [-.5, -4.5, -8.5, -12.5, -16.5]
    for s in (-1, 1):
        arch_wall('x', s * 6.45, F, N, 0, 3.95, [(z, 2.95, 1.78) for z in bays], .5, 'travertine', bevel=.03)
        # socle et corniche
        sweep([(s * 6.2, N), (s * 6.2, F)][::s], [(-.5, 3.95), (-.5, 4.12), (.1, 4.12), (.12, 4.09), (.1, 4.05), (.03, 4.0), (.0, 3.95)], 'travertine')
        for z in [2.0] + [b - 2 for b in bays[:-1]] + [-19.2]:   # appliques en laiton sur les piles
            if z < -18.5: continue
            box((s * 6.16, 1.95, z), (.05, .34, .07), 'brass', .008, kind='vc')
            cyl((s * 6.11, 1.95, z), .028, .30, 'lamp_warm', 14, kind='emit')
            spot((s * 6.07, 2.14, z), (s * 6.19, 4.1, z), 60, HONEY, 95, .9, .04)
            spot((s * 6.07, 1.76, z), (s * 6.19, 0, z), 50, HONEY, 95, .9, .04)
        # galerie latérale : plafond, mur du fond et niches
        floor(min(s * 6.7, s * X), max(s * 6.7, s * X), F, N, 3.62, 'plaster', sub=(2, 10), down=True)
        niche = [arch_outline(z, 1.7, 1.55, .55) for z in bays]
        plate([[(F, 0), (N, 0), (N, 3.62), (F, 3.62)], *niche], .28, 'plaster_warm', wallM('x', s * (X - .14)), bevel=.012)
        for i, z in enumerate(bays):
            q = [(s * (X - .01), .5, z + s * .95), (s * (X - .01), .5, z - s * .95), (s * (X - .01), 2.5, z - s * .95), (s * (X - .01), 2.5, z + s * .95)]
            quad(q, 'zellige_deep' if i % 2 == 0 else 'plaster_warm', sub=(3, 3))
            box((s * (X - .14), .53, z), (.30, .05, 1.72), 'travertine', .01)
            spot((s * (X - .06), 2.30, z), (s * (X - .10), .5, z), 48, HONEY, 120, .9, .05)
            spot((s * 7.7, 3.58, z), (s * 7.7, 0, z), 210, WARM, 80, .8, .06)
            cyl((s * 7.7, 3.615, z), .06, .012, 'lamp_warm', 20, kind='emit')
            pot = [(0, 0), (.09, 0), (.15, .06), (.19, .2), (.16, .34), (.08, .44), (.07, .5), (.095, .54), (.08, .54), (.06, .5), (0, .46)]
            if i % 2: lathe((s * (X - .17), .555, z), [(r * .9, y * 1.35) for r, y in pot], 'ceramic', 36, kind='vc')
            else:
                lathe((s * (X - .17), .555, z - .18), [(r * .75, y * .9) for r, y in pot], 'ceramic', 32, kind='vc')
                lathe((s * (X - .17), .555, z + .25), [(r * .6, y * 1.5) for r, y in pot], 'ceramic_dark', 32, kind='vc')
        # ---- étage : jardinières, lames de noyer, halo bleu Majorelle
        box((s * 6.5, 4.42, (N + F) / 2), (.42, .5, N - F - .1), 'travertine', .02)
        items = []
        for z in np.arange(N - .3, F + .2, -.36):
            for k in range(2): items.append(((s * (6.05 - .05 * k), 4.78, z + R.uniform(-.1, .1)), (R.uniform(-.1, .1), 0, R.uniform(.42, .6)), (-s * R.uniform(.0, .08), -R.uniform(.6, 1.5) * (.55 + .45 * abs(math.sin(z * 1.9 + s))), 0), 1))
            for k in range(2): items.append(((s * 6.5, 4.66, z + R.uniform(-.12, .12)), (R.uniform(-.2, .2), 0, R.uniform(.35, .5)), (s * R.uniform(-.25, .2), R.uniform(.3, .5), R.uniform(-.2, .2)), 0))
        # la texture de liane pend depuis le haut : axe hauteur = du bas vers le haut de l'image
        fix = [((o[0] + h[0], o[1] + h[1], o[2] + h[2]), w, (-h[0], -h[1], -h[2]), c) if c == 1 else (o, w, h, c) for o, w, h, c in items]
        cards(fix)
        quad([(s * X, 3.95, N if s > 0 else F), (s * X, 3.95, F if s > 0 else N), (s * X, H + .5, F if s > 0 else N), (s * X, H + .5, N if s > 0 else F)][::-1], 'plaster_blue', sub=(12, 3))
        for z in np.arange(N - .25, F, -.42):
            box((s * 7.6, 5.75, z), (.16, 3.3, .055), 'walnut', .004, seg=1, kind='vc')
        area((s * 8.4, 4.2, (N + F) / 2), (s * 8.95, 7, (N + F) / 2), 900, .3, 23, NIGHT)
        box((s * 7.7, 4.05, (N + F) / 2), (2.6, .06, N - F), 'plaster', 0)
    # ---- voûte en lames de noyer, fente de ciel au centre, gorges chaudes
    yv = lambda x: 6.45 + .95 * math.sqrt(max(0, 1 - (x / 7.7) ** 2)) * 1.6 - .55
    xs = [x for x in np.arange(-7.4, 7.41, .19) if abs(x) > 1.0]
    for x in xs:
        sl = (yv(x + .05) - yv(x - .05)) / .1
        bar(x, yv(x), N - .1, F + .1, .075, .07, math.atan(sl), 'walnut', 26)
    for i in range(24):
        x0, x1 = -7.7 + i * 15.4 / 24, -7.7 + (i + 1) * 15.4 / 24
        if abs((x0 + x1) / 2) < .95: continue
        quad([(x0, yv(x0) + .16, F), (x1, yv(x1) + .16, F), (x1, yv(x1) + .16, N), (x0, yv(x0) + .16, N)], 'plaster_dark', sub=(1, 8))
    for s in (-1, 1): box((s * 1.0, yv(1) + .12, (N + F) / 2), (.08, .5, N - F), 'walnut', .005)
    quad([(-1, 7.95, N), (1, 7.95, N), (1, 7.95, F), (-1, 7.95, F)], 'sky_slit', uv=(0, 0, 1, 1), kind='emit')
    for z in np.arange(2.0, F, -2.0): box((0, 7.35, z), (2.0, .2, .06), 'walnut', .005, kind='vc')
    area((0, 7.7, (N + F) / 2), (0, 0, (N + F) / 2), 560, 1.7, 22, '#93A5FF')
    for s in (-1, 1):
        box((s * 1.07, yv(1) - .1, (N + F) / 2), (.02, .02, N - F - .3), 'led_warm', 0, kind='emit')
        area((s * 6.75, 5.9, (N + F) / 2), (s * 3.0, 7.4, (N + F) / 2), 620, .2, 22, HONEY)
    # ---- mur du fond : porte en arche, écran, niche à la bouée, logo
    nich = arch_outline(4.7, 2.3, 1.7, .35)
    arch_wall('z', F, -X, X, 0, 8.0, [(0, 3.6, 1.55)], .5, 'travertine', holes=[nich, [(-6.12, .86), (-2.68, .86), (-2.68, 2.88), (-6.12, 2.88)]], bevel=.03)
    quad([(3.4, .3, F - .12), (6.0, .3, F - .12), (6.0, 3.0, F - .12), (3.4, 3.0, F - .12)], 'zellige_deep', sub=(3, 3))
    box((4.7, .335, F + .05), (2.32, .05, .36), 'travertine', .01)
    quad([(-6.2, .8, F - .1), (-2.6, .8, F - .1), (-2.6, 2.95, F - .1), (-6.2, 2.95, F - .1)], 'plaster_dark', sub=(4, 3))
    for x in np.arange(-6.06, -2.7, .1185): box((x, 1.87, F - .05), (.062, 2.02, .06), 'walnut', .004, seg=1, kind='vc')
    for x in (-5.4, -4.4, -3.4): spot((x, 2.84, F + .12), (x, .9, F - .06), 26, HONEY, 100, .9, .05)
    spot((4.7, 2.70, F + .12), (4.7, .4, F - .1), 90, WARM, 110, .9, .05)
    for s in (-1, 1): spot((s * 1.95, 3.4, F + .9), (s * 2.0, 0, F + .28), 120, HONEY, 76, .9, .05)
    for s in (-1, 1): spot((s * 4.7, 6.6, F + 3.4), (s * 4.7, 1.9, F + .2), 330, WARM, 50, .9, .1)
    M = wallM('z', F + .31); M = Matrix.Translation((0, 0, 4.5)) @ M
    logo_mark(M, 1.9, depth=.06)
    lathe((0, 4.5, F + .27), [(.98, 0), (.995, .012), (1.01, 0), (.995, -.012), (.98, 0)], 'led_warm', 72, (math.pi / 2, 0, 0), kind='emit')
    area((0, 4.5, F + .285), (0, 4.5, F), 60, 1.98, 1.98, HONEY, disk=1, spread=180)
    spot((0, 5.9, F + 2.2), (0, 4.5, F + .3), 160, '#FFE8CF', 50, .8)
    # ---- mur côté salon : trois arches et l'enseigne
    arch_wall('z', N, -X, X, 0, 8.0, [(x, 3.7, 1.45) for x in (-4.35, 0, 4.35)], .5, 'travertine', bevel=.03)
    M = Matrix.Translation((0, 0, 4.32)) @ wallM('z', N - .36, -1)
    logo_word(M, 1.35, 'brass', depth=.07)
    area((0, 4.45, N - .325), (0, 4.45, N), 46, 3.3, .8, HONEY, spread=180)
    spot((0, 6.9, N - 2.6), (0, 3.9, N - .3), 230, '#FFE8CF', 74, .9)
    # lumière d'ensemble, douce, au-dessus du bassin et des plages
    for z in (.9, -7.7, -12.3): spot((4.9, 6.6, z), (4.95, 0, z), 620, WARM, 44, .8, .08)
    for z in (.9, -3.4, -11): spot((-4.9, 6.6, z), (-4.95, 0, z), 480, WARM, 44, .8, .08)
    spot((0, 6.9, 1.4), (0, 0, .7), 420, WARM, 62, .8, .08)
    # ---- transats, plantes
    for s in (-1, 1):
        for z in (-2.5, -10.5, -14.5): lounger(s * 7.75, z, s)
        side_table(s * 7.75, -12.5)
        plantpot((s * 8.2, 0, 2.6), 1.25, 15, 3 + s); plantpot((s * 2.2, 0, F + .5), .78, 17, 9 + s)
    # douche de plage
    with ctx(kind='vc'):
        tube([(-5.55, 0, 2.7), (-5.55, 1.6, 2.7), (-5.55, 2.2, 2.7), (-5.42, 2.36, 2.55), (-5.3, 2.34, 2.4)], .02, 'brass', 12)
        cyl((-5.28, 2.31, 2.38), .13, .025, 'brass', 36); cyl((-5.55, 1.1, 2.655), .03, .07, 'brass', 16, rot=(math.pi / 2, 0, 0))
        cyl((-5.4, .006, 2.5), .3, .012, 'bronze', 40)
    stations()


def lounger(x, z, s):
    with ctx(kind='vc'):
        ry = -s * math.pi / 2; g = lambda a, y, b: (x + a * math.cos(ry) + b * math.sin(ry), y, z - a * math.sin(ry) + b * math.cos(ry))
        for a in (-.31, .31): box(g(a, .27, .1), (.05, .07, 1.95), 'walnut', .012, rot=(0, ry, 0))
        for b in np.arange(-.3, 1.05, .11): box(g(0, .3, b), (.6, .022, .075), 'walnut', .005, 1, rot=(0, ry, 0))
        for a in (-.31, .31):
            for b in (-.7, .95): box(g(a, .13, b), (.05, .26, .05), 'walnut', .008, 1, rot=(0, ry, 0))
        soft(g(0, .365, .33), (.62, .11, 1.36), 'linen', .045, .018, (0, ry, 0), 8, x + z)
        M = place(g(0, .57, -.62), (0, ry, 0)) @ Matrix.Rotation(-.62, 4, 'X')
        o = soft((0, 0, 0), (.62, .11, .78), 'linen', .045, .018, sub=8, seed=z); o.data.transform(M)
        o = pillow((0, 0, 0), .46, .24, .12, 'terry_blue', seed=z); o.data.transform(place(g(0, .76, -.72), (0, ry, 0)) @ Matrix.Rotation(-.95, 4, 'X'))
        towel(g(0, .44, .78), (.42, .3), 'terry_white', ry)


def side_table(x, z):
    with ctx(kind='vc'):
        lathe((x, 0, z), [(0, 0), (.2, 0), (.205, .012), (.19, .03), (.16, .2), (.15, .3), (.17, .42), (.205, .46), (.21, .48), (.2, .49), (0, .49)], 'travertine', 40, flute=20, fdepth=.012)
        lathe((x - .07, .49, z + .05), [(0, .01), (.05, .01), (.055, .02), (.04, .12), (.035, .19), (.045, .24), (.042, .24), (.03, .19), (0, .18)], 'ceramic', 24)
        for k in range(2): cyl((x + .08, .52 + k * .055, z - .05), .028, .24, 'terry_white', 16, rot=(math.pi / 2, .3 + k * .1, 0), bevel=.01)


def towel(c, s, mat, ry=0, h=.075, seed=0, **k):
    """serviette pliée en trois : le profil enroulé donne les vrais plis sur la tranche"""
    w, d = s; r = h / 6; pts = []
    y = [r, 3 * r, 5 * r]; x0, x1 = -d / 2 + r, d / 2 - r
    line = [(x1, y[0])] + [(x0 - math.sin(t * math.pi) * r, y[0] + r - math.cos(t * math.pi) * r) for t in np.linspace(0, 1, 6)] + [(x1 + math.sin(t * math.pi) * r, y[1] + r - math.cos(t * math.pi) * r) for t in np.linspace(0, 1, 6)] + [(x0, y[2])]
    t = r * .86; L = [Vector(p) for p in line]; up, dn = [], []
    for i, p in enumerate(L):
        q = (L[min(i + 1, len(L) - 1)] - L[max(i - 1, 0)]).normalized(); n = Vector((-q.y, q.x)); up.append(p + n * t); dn.append(p - n * t)
    prof = up + dn[::-1]; bm = bmesh.new(); rings = []
    for i in range(9):
        a = i / 8 * 2 - 1; e = 1 - .12 * abs(a) ** 8
        rings.append([bm.verts.new((a * w / 2, -p.x * (1 - .015 * abs(a) ** 6), p.y * e + noise.noise(Vector((a * 2, p.x * 9, seed))) * .003)) for p in prof])
    for a, b in zip(rings, rings[1:]):
        for j in range(len(prof)): bm.faces.new((a[j], a[(j + 1) % len(prof)], b[(j + 1) % len(prof)], b[j]))
    bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1])
    return from_bm(bm, mat, place(c, (0, ry, 0)), smooth=60, kind='vc', **k)


def plantpot(c, sc=1.0, n=10, seed=0, pot='travertine', kind='vc'):
    """grande plante à larges feuilles dans un cache-pot cannelé"""
    r = random.Random(seed * 13 + 5); x, y, z = c
    lathe(c, [(0, 0), (.2 * sc, 0), (.24 * sc, .03), (.27 * sc, .3 * sc), (.28 * sc, .46 * sc), (.265 * sc, .48 * sc), (.24 * sc, .45 * sc), (0, .42 * sc)], pot, 44, flute=22, fdepth=.014, kind='vc')
    leaves = []
    for i in range(n):   # du cœur (dressé) vers le bord (retombant) : la touffe est pleine, les tiges se courbent
        q = i / max(1, n - 1); a = i * 2.399 + r.uniform(-.25, .25); ca, sa = math.cos(a), math.sin(a)
        up = sc * (1.32 - .92 * q + r.uniform(-.10, .10)); out = sc * (.07 + .40 * q + r.uniform(-.03, .05))
        b = (x + ca * .07 * sc, y + .43 * sc, z + sa * .07 * sc); t = (x + ca * out, y + .43 * sc + up, z + sa * out)
        m = (b[0] * .82 + t[0] * .18, b[1] * .42 + t[1] * .58, b[2] * .82 + t[2] * .18)
        tube([b, m, t], .010 * sc, 'stem', 7, 7, kind='vc')
        lean = .35 + .75 * q
        leaves.append((t, (ca * lean, 1.05 - .45 * q, sa * lean), r.uniform(.62, .86) * sc, r.uniform(.27, .36) * sc, r.uniform(1.5, 2.3)))
    bigleaf(leaves)


# ================================================================== LES TRACES D'UN COURS
def goggles(c, ry, lens='blue', strap='orange', sc=1.0):
    """petites lunettes de piscine posées à plat"""
    M = place(c, (0, ry, 0)); W = lambda x, y, z: tuple(M @ V(x * sc, y * sc, z * sc)); S_ = lambda P: [(p[0], p[2], -p[1]) for p in P]
    for sx in (-1, 1):
        ring = [W(sx * .040 + math.cos(t) * .031, .017 + abs(math.cos(t)) * .003, math.sin(t) * .022) for t in np.linspace(0, TAU, 25)]
        tube(S_(ring), .0065 * sc, strap, 8, raw=True)
        o = soft((0, 0, 0), (.052 * sc, .014 * sc, .034 * sc), lens, .012 * sc, .004 * sc, sub=4); o.data.transform(place(S_([W(sx * .040, .018, 0)])[0], (0, ry, 0)))
    tube(S_([W(-.010, .02, .004), W(0, .024, .006), W(.010, .02, .004)]), .004 * sc, strap, 8, 5)
    tube(S_([W(.071, .012, 0), W(.115, .008, -.035), W(.10, .006, -.11), W(.0, .006, -.145), W(-.105, .006, -.10), W(-.115, .008, -.03), W(-.071, .012, 0)]), .0042 * sc, strap, 8, 8)


def flipflops(c, ry, sole='blue', strap='orange', L=.17):
    """claquettes d'enfant, la paire un peu de travers"""
    for sx, r2 in ((-1, .10), (1, -.22)):
        M = place((c[0] + sx * .056 * math.cos(ry), c[1], c[2] - sx * .056 * math.sin(ry)), (0, ry + r2, 0))
        out = [(math.cos(t) * (.030 + .009 * max(0, math.sin(t))) + sx * -.004 * math.sin(t), math.sin(t) * L / 2) for t in np.linspace(0, TAU, 33)[:-1]]
        plate([out], .017, sole, M @ Matrix.Translation((0, 0, .009)), bevel=.004)
        P = [tuple(M @ V(*q)) for q in ((-.036, .012, -.012), (-.022, .040, -.024), (.022, .040, -.024), (.036, .012, -.012))]
        tube([(p[0], p[2], -p[1]) for p in P], .0085, strap, 8, 7)


def dolphin_gap(pieces, R):
    """le logo est un disque en deux morceaux : le dauphin est le vide entre leurs bords intérieurs"""
    out = []
    for o in pieces:
        n = len(o); inn = [math.hypot(*q) < R * .955 for q in o]; k = next(i for i in range(n) if inn[i] and not inn[i - 1])
        run = [o[k - 1]]
        while inn[k % n]: run.append(o[k % n]); k += 1
        out += run + [o[k % n]]
    return out


def lesson_things():
    with ctx(kind='vc'):
        # au pied de l'échelle : les claquettes d'un enfant, ses lunettes sur la margelle
        flipflops((-5.02, .085, -3.12), math.pi / 2 + .12)
        goggles((-4.62, .032, -2.78), -.7, 'blue', 'orange', 1.25)
        # au bout du banc : le sac de piscine au logo
        lathe((4.98, 0, -10.62), [(0, .004), (.165, .004), (.182, .02), (.188, .12), (.190, .26), (.178, .33), (.150, .375), (.118, .392), (.105, .398), (0, .392)], 'terry_white', 48, flute=16, fdepth=.004, smooth=60)
        tor_h((4.98, .395, -10.62), .108, .011, 'orange')
        tube([(4.98 - .13, .30, -10.62 + .13), (4.80, .47, -10.52), (4.86, .55, -10.62), (4.98 - .06, .42, -10.70)], .009, 'orange', 8, 8)
        D_ = lambda d: place((4.98 - d * .836, .19, -10.62 + d * .548), (0, -math.pi / 2 + .58, 0)) @ Matrix.Rotation(math.pi / 2, 4, 'X')
        L_ = logo(MARK[0][1], MARK_BOX, .23, 2); R_ = max(math.hypot(*q) for o in L_ for q in o)
        plate([dolphin_gap(L_, R_)], .006, 'cream', D_(.1935))   # le dauphin, plein, à fleur du disque
        plate(L_, .006, 'blue', D_(.1935))
        goggles((4.98, .475, -11.83), 1.2, 'ink', 'blue', 1.1)


def tor_h(c, R, r, mat):
    lathe(c, [(R + math.cos(t / 10 * TAU) * r, math.sin(t / 10 * TAU) * r) for t in range(11)], mat, 32, smooth=180)


# ================================================================== LES OBJETS QUI OUVRENT LES FICHES
def stations():
    # ---- Votre coach : la chaise de maître-nageuse
    PIVOT['coach'] = (5.0, 0, -7.6)
    with ctx(group='coach', kind='vc'):
        a = math.pi / 2 + .25; T = lambda x, y, z: (5.0 + x * math.cos(a) + z * math.sin(a), y, -7.6 - x * math.sin(a) + z * math.cos(a))
        for sx in (-1, 1):
            tube([T(sx * .40, 0, -.42), T(sx * .33, 1.62, -.27)], [.028, .024], 'walnut', 14, raw=True)
            tube([T(sx * .40, 0, .42), T(sx * .33, 1.62, .27), T(sx * .325, 2.42, .37)], [.028, .024, .02], 'walnut', 14, raw=True)
            tube([T(sx * .345, 1.86, .30), T(sx * .36, 1.88, .05), T(sx * .355, 1.87, -.24), T(sx * .33, 1.62, -.27)], .02, 'walnut', 12, 5)
            for y in (.55, 1.1): tube([T(sx * (.40 - y * .043), y, -.42 + y * .092), T(sx * (.40 - y * .043), y, .42 - y * .092)], .014, 'brass', 10, raw=True)
        for k in range(4):
            y = .3 + k * .35; w = .78 - y * .085; o = box((0, 0, 0), (w, .03, .1), 'walnut', .01); o.data.transform(place(T(0, y, -.42 + y * .092 - .01), (0, a, 0)))
        o = soft((0, 0, 0), (.66, .09, .56), 'boucle', .04, .015, sub=8); o.data.transform(place(T(0, 1.675, 0), (0, a, 0)))
        box(T(0, 1.61, 0), (.7, .035, .6), 'walnut', .012, rot=(0, a, 0))
        for k in range(5): o = box((0, 0, 0), (.64, .07, .02), 'walnut', .008); o.data.transform(place(T(0, 1.86 + k * .125, .315 + k * .0155), (0, a, 0)) @ Matrix.Rotation(.12, 4, 'X'))
        # serviette bleue brodée au logo, posée sur le dossier
        bm = bmesh.new(); prof = [(2.03, .262), (2.2, .284), (2.38, .312), (2.425, .335), (2.43, .37), (2.40, .392), (2.2, .372), (1.86, .33), (1.62, .30)]; rows = []
        for y, z in prof: rows.append([bm.verts.new(V(*T(x, y, z + math.sin(x * 34 + y * 3) * .005))) for x in np.linspace(-.23, .23, 15)])
        for p, q in zip(rows, rows[1:]):
            for j in range(14): bm.faces.new((p[j], p[j + 1], q[j + 1], q[j]))
        from_bm(bm, 'terry_blue', smooth=180)
        plate(logo(MARK[0][1], MARK_BOX, .2, 2), .004, 'cream', place(T(0, 2.16, .270), (0, a + math.pi, 0)) @ Matrix.Rotation(math.pi / 2 + .12, 4, 'X'))
        # planches et sac au pied de la chaise
        for k, m in enumerate(('cream', 'orange', 'blue')):
            o = plate([[(-.21, -.29), (.21, -.29), (.21, .12)] + [(.21 * math.cos(t), .12 + .2 * math.sin(t)) for t in np.linspace(0, math.pi, 12)][1:-1] + [(-.21, .12)]], .036, m, Matrix.Identity(4), bevel=.01, kind='vc')
            o.data.transform(place((5.62 + k * .05, .315, -6.75), (0, math.pi / 2 - .12, 0)) @ Matrix.Rotation(math.pi / 2 + .16, 4, 'X'))
    # ---- Pour qui ? : trois plots
    for i, (x, sub, t) in enumerate(((2.5, 'aquababy', 'BÉBÉS'), (0, 'enfants', 'ENFANTS'), (-2.5, 'adultes', 'ADOS · ADULTES'))):
        g = f'nageurs:{sub}'; PIVOT[g] = (x, 0, .75)
        with ctx(group=g):
            box((x, .31, .78), (.62, .62, .56), 'travertine', .03, 4)
            box((x, .655, .74), (.68, .05, .70), 'walnut', .016, 3, rot=(.1, 0, 0))
            box((x, .012, .78), (.66, .03, .60), 'brass', .004)
            M = lambda y: Matrix.Translation((x, 0, y)) @ wallM('z', .492, -1)
            with ctx(kind='vc'):
                text(str(i + 1), .21, 'brass', M(.355), .022, bevel=.002)
                text(t, .036, 'bronze', M(.13), .010, .22)
                tube([(x - .2, .5, .5), (x - .2, .53, .44), (x + .2, .53, .44), (x + .2, .5, .5)], .011, 'brass', 10, 5)
    # ---- Le premier cours : échelle, et tapis de sortie
    PIVOT['premier-cours'] = (-3.75, 0, -3.3)
    with ctx(group='premier-cours', kind='vc'):
        for dz in (-.27, .27):
            tube([(-4.42, .03, -3.3 + dz), (-4.42, .62, -3.3 + dz), (-4.30, .86, -3.3 + dz), (-4.02, .90, -3.3 + dz), (-3.72, .72, -3.3 + dz), (-3.62, .3, -3.3 + dz), (-3.62, -.4, -3.3 + dz), (-3.62, -1.3, -3.3 + dz)], .021, 'steel', 14, 7)
            cyl((-4.42, .055, -3.3 + dz), .05, .02, 'steel', 24)
        for k in range(4): box((-3.61, -.25 - k * .3, -3.3), (.1, .028, .52), 'steel', .01, 3)
    towel((-5.0, .045, -3.3), (.72, .46), 'terry_white', math.pi / 2, .04)
    # ---- Tarifs : le banc et ses trois piles
    PIVOT['tarifs'] = (5.0, 0, -12.2)
    with ctx(group='tarifs'):
        for z in (-13.0, -11.4): box((5.0, .2, z), (.42, .4, .16), 'travertine', .02, 3)
        box((5.0, .435, -12.2), (.52, .07, 2.25), 'walnut', .018, 3)
        for n, z in ((3, -11.48), (2, -12.18), (1, -12.88)):
            for k, m in enumerate((['terry_white'], ['terry_white', 'terry_blue'], ['terry_white', 'terry_orange', 'terry_blue'])[n - 1]):
                towel((5.0, .472 + k * .078, z), (.36, .46), m, math.pi / 2 + (.05 if k % 2 else -.03), seed=k + n)
    lesson_things()
    # ---- Avis : cadre de l'écran
    PIVOT['avis'] = (-4.4, 1.87, -20)
    with ctx(group='avis', kind='vc'):
        sweep_frame(-4.4, 1.87, F_ + .06, 3.06, 1.02)
    # ---- Questions : la bouée
    PIVOT['faq'] = (4.7, 1.5, -20)
    with ctx(group='faq', kind='vc'):
        for k in range(4):
            for m, a0, a1 in (('cream', 0, 64), ('blue', 64, 90)):
                tor(4.7, 1.62, F_ + .06, .36, .105, m, math.radians(k * 90 + a0 + 13), math.radians(k * 90 + a1 + 13))
        P = [(4.7 + math.cos(t) * (.48 + .035 * math.cos(4 * t + .2)), 1.62 + math.sin(t) * (.48 + .035 * math.cos(4 * t + .2)), F_ + .09) for t in np.linspace(0, TAU, 49)]
        tube(P, .010, 'rope', 8, raw=True)
        cyl((4.7, 2.17, F_ + .02), .02, .14, 'brass', 16, rot=(math.pi / 2, 0, 0))


F_ = -20.0


def tor(cx, cy, cz, Rr, r, mat, a0, a1, n=14, m=20):
    bm = bmesh.new(); rings = []
    for i in range(n + 1):
        a = a0 + (a1 - a0) * i / n
        rings.append([bm.verts.new(V(cx + math.cos(a) * (Rr + math.cos(b) * r), cy + math.sin(a) * (Rr + math.cos(b) * r), cz + math.sin(b) * r * .8)) for b in [j / m * TAU for j in range(m)]])
    for p, q in zip(rings, rings[1:]):
        for j in range(m): bm.faces.new((p[j], p[(j + 1) % m], q[(j + 1) % m], q[j]))
    return from_bm(bm, mat, smooth=180)


def sweep_frame(cx, cy, cz, w, h):
    """cadre de laiton de l'écran : quatre profilés, et le dos de l'appareil"""
    t = .045
    for k in (-1, 1):
        box((cx, cy + k * (h + t) / 2, cz), (w + 2 * t, t, .11), 'brass', .006)
        box((cx + k * (w + t) / 2, cy, cz), (t, h, .11), 'brass', .006)
    box((cx, cy, cz - .02), (w + .04, h + .04, .05), 'ink', .01)


# ================================================================== LE SALON
def sign():
    """l'enseigne de l'accueil, suspendue devant l'arche centrale : on passe dessous pour entrer dans la piscine"""
    z, H = 4.06, 3.4
    at = lambda y, dz=0: Matrix.Translation((0, 0, y)) @ wallM('z', z + dz)
    PIVOT['enseigne'] = (0, H, z)
    with ctx(group='enseigne', kind='vc'):
        # lettres boîtiers : chant de laiton, face d'opaline
        w = lambda subs: logo(subs, brand.BOX, 1.0, .05)
        plate(w(brand.myliza()), .07, 'brass', at(2.32), bevel=.003)
        plate(w(brand.myliza()), .004, 'opal', at(2.32, .037), grow=-.006, kind='emit')
        plate(w(brand.swim()), .03, 'neon', at(2.32, .02), kind='emit')
        text('Bienvenue chez', .135, 'brass', at(3.0), .05, face='MLS_SIGN')
        text('Bienvenue chez', .135, 'opal', at(3.0, .027), .004, face='MLS_SIGN', kind='emit')
        # rails et tiges de suspension
        for y, l in ((3.0, 1.30), (2.60, 2.44), (2.24, 2.44), (1.93, 2.52)): cyl((0, y, z - .045), .007, l, 'brass', 10, rot=(0, 0, math.pi / 2))
        for x in (-.98, .98): cyl((x, (H + 1.93) / 2, z - .045), .007, H - 1.93, 'brass', 10)
    # sur la poutre, juste au-dessus : la promesse
    with ctx(kind='emit'): text("Se sentir libre dans l'eau", .088, 'opal', Matrix.Translation((0, 0, H - .092)) @ wallM('z', 4.984), .006, spacing=.06, face='MLS_SIGN')
    area((0, 2.42, z + .1), (0, .9, z + 3.4), 95, 2.4, .7, '#FFD9AE')
    area((0, 1.9, z + .06), (0, 0, z + .7), 34, 2.4, .12, '#FF8A3D')
    area((0, 2.5, z - .12), (0, 1.6, z - 3), 40, 2.4, .7, '#FFD9AE')


def lounge():
    N, B, X, H = 3.75, 14.0, 7.0, 3.4
    sign()
    floor(-X, X, 3.5, B, 0, 'limestone', sub=(8, 6))
    floor(-X, X, 3.5, B, H, 'plaster', sub=(8, 6), down=True)
    # poutres de noyer et gorge lumineuse
    for z in np.arange(4.9, 13.6, 1.45): box((0, H - .09, z), (14, .18, .16), 'walnut', .008, sub=None) if False else box((0, H - .09, z), (14, .18, .16), 'walnut', .008)
    for s in (-1, 1):
        box((s * 6.72, H - .16, 8.8), (.56, .1, 10.4), 'plaster', .01)
        box((s * 6.42, H - .115, 8.8), (.012, .03, 10.2), 'led_warm', 0, kind='emit')
        area((s * 6.4, H - .13, 8.8), (0, H, 8.8), 44, .06, 10.2, WARM)
    # ---- mur gauche : noyer cannelé, cheminée en travertin, niches en arche
    wall = [[(3.5, 0), (14, 0), (14, H), (3.5, H)], arch_outline(5.65, 1.35, 1.75, .5), arch_outline(11.75, 1.35, 1.75, .5)]
    plate(wall, .3, 'travertine', wallM('x', -X + .15), bevel=.012)
    for z in (5.65, 11.75):
        quad([(-X + .02, .45, z + .8), (-X + .02, .45, z - .8), (-X + .02, 2.6, z - .8), (-X + .02, 2.6, z + .8)][::-1], 'zellige_deep', sub=(3, 4))
        for y in (.5, 1.12, 1.74): box((-X + .16, y, z), (.30, .035, 1.36), 'brass' if y > .6 else 'travertine', .006)
        for y in (1.10, 1.72, 2.36): spot((-X + .22, y - .02, z), (-X + .1, y - .7, z), 9, HONEY, 140, .9, .04)
        for y in (1.098, 1.718): box((-X + .27, y, z), (.012, .008, 1.2), 'led_warm', 0, kind='emit')
    with ctx(kind='vc'):
        vase = lambda c, h, m, f=1: lathe(c, [(r * h * f, y * h) for r, y in ((0, 0), (.16, 0), (.24, .12), (.30, .32), (.27, .55), (.14, .78), (.12, .88), (.16, 1), (.13, 1), (.09, .88), (0, .8))], m, 32)
        def books(z, y, n, seed):
            r = random.Random(seed); q = z
            for i in range(n):
                t = r.uniform(.028, .05); h = r.uniform(.2, .29); box((-X + .17, y + h / 2, q), (.17, h, t), r.choice(['cream', 'blue', 'orange', 'ceramic_dark', 'linen', 'plaster_warm']), .003, 1); q += t + .002
        for z, f in ((5.65, 1), (11.75, -1)):
            vase((-X + .16, .518, z - .36 * f), .42, 'ceramic'); vase((-X + .16, .518, z + .1 * f), .3, 'orange_matte', 1.25); books(z + .28, .518, 6, z)
            vase((-X + .16, 1.138, z + .38 * f), .36, 'ceramic_dark', .8); books(z - .5, 1.138, 8, z + 1); ball((-X + .16, 1.22, z + .1 * f), .08, 'brass', 28)
            vase((-X + .16, 1.758, z), .46, 'ceramic', .7)
    fz = 8.7
    box((-X + .42, 1.7, fz), (.56, H, 2.9), 'travertine', .02)
    for y, h, w in ((.62, .56, 1.9),):
        box((-X + .71, y, fz), (.02, h, w), 'ink', .0); box((-X + .73, y - h / 2 - .03, fz), (.12, .05, w + .2), 'brass', .006)
    box((-X + .8, .16, fz), (.42, .32, 2.9), 'limestone', .02)
    for k in range(5):
        a = .15 - k * .06; tube([(-X + .82, .385 + (k % 2) * .06, fz - .6 + k * .25), (-X + .78 + a * .3, .41 + (k % 2) * .06, fz - .05 + k * .16)], .036, 'char', 9, raw=True, kind='vc')
    point((-X + 1.0, .62, fz), 26, '#FF7A2A', .16)
    area((-X + .95, .6, fz), (0, .2, fz), 46, .5, 1.6, '#FF8A3C')
    # relief au-dessus du foyer : la pastille au dauphin en laiton
    M = Matrix(((0, 0, 1, -X + .72), (1, 0, 0, -fz), (0, 1, 0, 2.18), (0, 0, 0, 1)))
    logo_mark(M, 1.05, 'brass', 'brass', .03)
    spot((-X + 1.75, H - .05, fz), (-X + .7, 2.1, fz), 70, WARM, 56, .8)
    # ---- mur du fond : onyx rétroéclairé et logo (vu depuis le bassin et dans les reflets)
    quad([(X, 0, B), (-X, 0, B), (-X, H, B), (X, H, B)], 'plaster_warm', sub=(8, 3))
    for k in range(3):
        x0 = 2.7 - k * 1.8; quad([(x0, .35, B - .12), (x0 - 1.79, .35, B - .12), (x0 - 1.79, 3.05, B - .12), (x0, 3.05, B - .12)], 'onyx', uv=(k / 3, 0, (k + 1) / 3, 1), kind='emit')
    for x in (-2.72, 2.72): box((x, 1.7, B - .1), (.04, 2.74, .1), 'brass', .004)
    for y in (.33, 3.07): box((0, y, B - .1), (5.48, .04, .1), 'brass', .004)
    M = Matrix.Translation((0, 0, 1.95)) @ wallM('z', B - .2, -1); logo_word(M, .92, 'bronze', 'bronze', .05)
    area((0, 1.7, B - .16), (0, 1.5, 6), 95, 5.3, 2.6, '#FFCB98')
    for s in (-1, 1): spot((s * 4.9, H - .05, B - .8), (s * 4.9, .6, B - .1), 34, WARM, 70, .9)
    # ---- mur droit : bar à tisanes, façade en zellige
    quad([(X, 0, 3.5), (X, 0, B), (X, H, B), (X, H, 3.5)][::-1], 'plaster_warm', sub=(8, 3))
    for z in np.arange(5.2, 11.75, .115): box((X - .05, 1.62, z), (.05, 3.2, .06), 'walnut', .004, 1, kind='vc')
    box((X - .02, 1.62, 8.45), (.03, 3.2, 6.6), 'walnut', 0)
    for y in (1.55, 2.12):
        box((X - .2, y, 8.45), (.3, .035, 5.4), 'brass', .006); box((X - .08, y - .024, 8.45), (.012, .01, 5.2), 'led_warm', 0, kind='emit')
        area((X - .12, y - .03, 8.45), (X - .14, y - 1, 8.45), 22, .04, 5.2, HONEY)
    with ctx(kind='vc'):
        r = random.Random(4)
        for y in (1.57, 2.14):
            z = 5.95
            while z < 11.0:
                k = r.random()
                if k < .4:
                    for j in range(3): lathe((X - .2, y, z + j * .1), [(0, 0), (.026, 0), (.04, .03), (.043, .08), (.04, .08), (.035, .03), (0, .012)], 'ceramic', 20)
                    z += .42
                elif k < .7: vase((X - .2, y, z), r.uniform(.22, .34), r.choice(['ceramic', 'orange_matte', 'ceramic_dark']), r.uniform(.8, 1.2)); z += .3
                else: lathe((X - .2, y, z), [(0, 0), (.05, 0), (.055, .01), (.055, .17), (.05, .19), (.05, .2), (.035, .205), (0, .21)], 'amber_glass', 24); z += .17
    box((5.2, .52, 8.45), (.62, .96, 5.4), 'zellige_deep', .02, 3); box((5.2, .03, 8.45), (.56, .07, 5.3), 'bronze', 0)
    box((5.17, 1.03, 8.45), (.80, .06, 5.62), 'travertine', .02, 4)
    box((4.86, .985, 8.45), (.012, .012, 5.2), 'led_warm', 0, kind='emit'); area((4.83, .98, 8.45), (4.86, 0, 8.45), 26, .04, 5.2, HONEY)
    for z in (6.7, 8.45, 10.2):
        cyl((5.05, 2.95, z), .004, .9, 'bronze', 6, kind='vc'); ball((5.05, 2.4, z), .125, 'globe', 28, kind='emit'); cyl((5.05, 2.54, z), .035, .05, 'brass', 20, kind='vc'); point((5.05, 2.4, z), 20, WARM, .12)
        stool(4.35, z + .35)
    lathe((5.2, 1.06, 6.2), [(0, 0), (.1, 0), (.14, .05), (.15, .14), (.1, .22), (.11, .24), (.09, .24), (0, .2)], 'ceramic', 32, kind='vc')
    cards([((5.2, 1.26, 6.2), (math.cos(a) * .4, 0, math.sin(a) * .4), (R.uniform(-.2, .2), R.uniform(.4, .6), R.uniform(-.2, .2)), 0) for a in np.linspace(0, 3, 5)])
    # ---- le coin salon : canapé courbe, fauteuils, tables, tapis, suspension
    cx, cz = -2.7, 8.5
    lathe((cx, 0, cz), [(0, .022), (2.28, .022), (2.32, .012), (2.33, 0)], 'rug', 96, smooth=60)
    curved_sofa(cx, cz - .1, 1.95, 196, 352, 'boucle', [('terry_orange', 212), ('velvet_blue', 226), ('linen', 322), ('terry_orange', 338)])
    for x, z, rr, h in ((cx - .15, cz + .05, .52, .34), (cx + .52, cz + .52, .32, .44)):
        lathe((x, 0, z), [(0, 0), (rr * .82, 0), (rr * .84, .02), (rr * .84, h - .07), (rr, h - .05), (rr, h - .01), (rr - .012, h), (0, h)], 'travertine', 72, flute=36 if rr > .4 else 24, fdepth=0)
    with ctx(kind='vc'):
        y = .34
        for k, (m, w) in enumerate((('blue', .30), ('cream', .26), ('orange', .22))): box((cx - .32, y + .018 + k * .034, cz + .12), (w, .03, w * .74), m, .003, rot=(0, .3 + k * .2, 0))
        vase((cx + .06, y, cz - .08), .24, 'ceramic'); cyl((cx + .55, .47, cz + .5), .045, .06, 'globe', 24, kind='emit'); lathe((cx + .55, .44, cz + .5), [(0, 0), (.06, 0), (.062, .1), (.058, .1), (.055, .01), (0, .01)], 'amber_glass', 28)
        cards([((cx + .06, y + .2, cz - .08), (math.cos(a) * .42, 0, math.sin(a) * .42), (R.uniform(-.18, .18), R.uniform(.42, .58), R.uniform(-.18, .18)), 0) for a in (0, 1.1, 2.1)])
    point((cx + .55, .52, cz + .5), 2.2, HONEY, .04)
    armchair(cx - 1.5, cz + 1.75, 2.35); armchair(cx + .55, cz + 2.45, 3.45)
    for dx, dz, y, r in ((0, 0, 2.28, .17), (.42, .22, 2.55, .12), (-.36, .3, 2.62, .135), (-.12, -.42, 2.48, .11), (.34, -.3, 2.72, .1)):
        ball((cx + dx, y, cz + dz), r, 'globe', 32, kind='emit'); cyl((cx + dx, y + r + .02, cz + dz), .03, .05, 'brass', 20, kind='vc'); cyl((cx + dx, (y + r + H) / 2, cz + dz), .003, H - y - r, 'bronze', 6, kind='vc')
    point((cx, 2.4, cz), 48, '#FFEBD6', .3)
    spot((cx + 1.6, H - .22, cz + 1.8), (cx, .3, cz), 110, '#FFEBD6', 72, .8, .07)
    # banquette au pied des arches, plantes, lampadaire
    plantpot((-6.05, 0, 4.55), 1.35, 12, 21); plantpot((6.1, 0, 4.4), 1.2, 11, 22); plantpot((5.9, 0, 12.9), 1.3, 12, 23); plantpot((-5.9, 0, 13.0), 1.2, 11, 24)
    with ctx(kind='vc'):
        tube([(-5.5, 0, 10.7), (-5.5, 1.5, 10.7), (-5.35, 1.85, 10.55), (-5.05, 1.86, 10.25)], .012, 'brass', 10); cyl((-5.5, .012, 10.7), .15, .022, 'brass', 40)
    lathe((-5.03, 1.60, 10.23), [(.2, 0), (.13, .22), (.125, .22), (.195, 0)], 'shade', 40, kind='emit', smooth=180); point((-5.03, 1.66, 10.23), 26, HONEY, .08)
    for x, z in ((1.9, 5.3), (1.9, 8.4), (1.9, 11.4), (-.8, 5.3)):
        cyl((x, H - .004, z), .05, .01, 'lamp_warm', 20, kind='emit'); spot((x, H - .03, z), (x, 0, z), 62, '#FFEBD6', 60, .8)


def stool(x, z):
    with ctx(kind='vc'):
        soft((x, .73, z), (.36, .08, .36), 'velvet_blue', .035, .01, sub=5); cyl((x, .68, z), .17, .02, 'walnut', 32)
        for k in range(4):
            a = k * math.pi / 2 + .78; tube([(x + math.cos(a) * .12, .68, z + math.sin(a) * .12), (x + math.cos(a) * .2, 0, z + math.sin(a) * .2)], .011, 'brass', 8, raw=True)
        tube([(x + math.cos(a) * .172, .26, z + math.sin(a) * .172) for a in np.linspace(0, TAU, 33)], .007, 'brass', 8, raw=True)


def curved_sofa(cx, cz, r, a0, a1, mat, pillows=(), base='walnut', h=1.0):
    P = arc(cx, cz, r, a0, a1, 44)            # sens horaire vu de dessus : l'extérieur (dossier) est à droite
    side = 1
    g = lambda pr: [(o * side, y) for o, y in pr]
    sweep(arc(cx, cz, r, a0 + 2, a1 - 2, 40), g([(-.36, .02), (.36, .02), (.36, .11), (-.36, .11)]), base, kind='vc')
    seat = rrect(.92, .27, .115, 6, -.02, .275)
    n = 3
    for k in range(n):
        b0, b1 = a0 + (a1 - a0) * k / n + .5, a0 + (a1 - a0) * (k + 1) / n - .5
        rounded_sweep(cx, cz, r, b0, b1, seat, mat, .09)
    rounded_sweep(cx, cz, r, a0 - 1, a1 + 1, rrect(.30, .62 * h, .13, 7, .40, .11 + .31 * h + .02), mat, .12)
    for i, (m, a) in enumerate(pillows):
        t = math.radians(a); d = r + .12; x, z = cx + math.cos(t) * d, cz + math.sin(t) * d
        o = pillow((0, 0, 0), .46 - .04 * (i % 2), .44 - .04 * (i % 2), .17, m, seed=i + a)
        o.data.transform(place((x, .62, z), (0, math.atan2(-math.cos(t), -math.sin(t)), 0)) @ Matrix.Rotation(-.28, 4, 'X') @ Matrix.Rotation(.12 * (-1) ** i, 4, 'Y'))


def rounded_sweep(cx, cz, r, a0, a1, prof, mat, cap):
    """coussin courbe à bouts arrondis : le profil se resserre aux extrémités"""
    n = 30; mx = sum(p[0] for p in prof) / len(prof); my = sum(p[1] for p in prof) / len(prof); bm = bmesh.new(); rings = []
    L = math.radians(abs(a1 - a0)) * r; ts = []
    for i in range(7): ts.append(cap / L * (1 - math.cos(i / 6 * math.pi / 2)))
    ts = ts + [cap / L + (1 - 2 * cap / L) * i / n for i in range(1, n)] + [1 - t for t in ts[::-1]]
    for t in ts:
        d = min(t, 1 - t) * L; k = 1 if d >= cap else math.sqrt(max(0, 1 - (1 - d / cap) ** 2)); a = math.radians(a0 + (a1 - a0) * t)
        rr = []
        for o, y in prof:
            sx, sy = max(.0, abs(o - mx) - cap * (1 - k)) * math.copysign(1, o - mx), max(.0, abs(y - my) - cap * (1 - k)) * math.copysign(1, y - my)
            w = noise.noise(Vector((o * 4, y * 4, a * r * 1.6))) * .008
            q = r + mx + sx + w * .5; rr.append(bm.verts.new(V(cx + math.cos(a) * q, my + sy + w, cz + math.sin(a) * q)))
        rings.append(rr)
    m = len(prof)
    for p, q in zip(rings, rings[1:]):
        for j in range(m): bm.faces.new((p[j], p[(j + 1) % m], q[(j + 1) % m], q[j]))
    bm.faces.new(rings[0]); bm.faces.new(rings[-1][::-1])
    return from_bm(bm, mat, smooth=70, kind='vc')


def armchair(x, z, ang, mat='velvet_blue', base='brass'):
    """fauteuil coque : ang = direction du dossier (radians, plan x z)"""
    d = math.degrees(ang) - 90 + 90
    with ctx(kind='vc'):
        rounded_sweep(x, z, .36, d - 118, d + 118, rrect(.15, .50, .07, 6, 0, .48), mat, .07)
        lathe((x, .22, z), [(0, 0), (.33, 0), (.36, .04), (.37, .12), (.34, .19), (.25, .215), (0, .225)], mat, 40, smooth=180)
        for k in range(4):
            a = k * math.pi / 2 + .78; tube([(x + math.cos(a) * .24, .25, z + math.sin(a) * .24), (x + math.cos(a) * .3, 0, z + math.sin(a) * .3)], [.014, .009], base, 10, raw=True)
        t = math.radians(d); o = pillow((0, 0, 0), .38, .34, .13, 'terry_orange', seed=x)
        o.data.transform(place((x + math.cos(t) * .16, .6, z + math.sin(t) * .16), (0, math.atan2(-math.cos(t), -math.sin(t)), 0)) @ Matrix.Rotation(-.25, 4, 'X'))


# ================================================================== LA TERRASSE
def terrace():
    F = -20.25
    floor(-13, 13, -36.2, F, 0, 'paving', sub=(10, 8))
    floor(-30, 30, -60, -36.2, -.02, 'lawn', sub=(8, 5)); floor(-30, -13, -36.2, F, -.02, 'lawn', sub=(3, 4)); floor(13, 30, -36.2, F, -.02, 'lawn', sub=(3, 4))
    for s in (-1, 1): quad([(s * 9 if s > 0 else -16, 0, -20.2), (16 if s > 0 else -9, 0, -20.2), (16 if s > 0 else -9, 8, -20.2), (s * 9 if s > 0 else -16, 8, -20.2)][::-1], 'travertine', sub=(2, 2))
    # ---- pergola de noyer, voilages, guirlandes (les ampoules sont animées dans le site)
    PX, PZ = (-6.6, 0, 6.6), (-22.0, -28.4, -34.8)
    for x in PX:
        for z in PZ:
            if x == 0 and z != PZ[0]: continue
            if x == 0: continue
            box((x, 1.55, z), (.17, 3.1, .17), 'walnut', .014, 2); box((x, .05, z), (.24, .1, .24), 'bronze', .01)
    for z in PZ: box((0, 3.05, z), (13.9, .24, .17), 'walnut', .014)
    for s in (-1, 1): box((s * 6.6, 3.05, -28.4), (.17, .24, 13.4), 'walnut', .014)
    for x in np.arange(-6.6, 6.61, .44): box((x, 3.24, -28.4), (.06, .14, 13.6), 'walnut', .004, 1)
    for x in (-6.6, 6.6):
        for z in PZ: curtain(x, z + (.2 if z < -30 else -.2 if z > -25 else .2), 1 if z > -30 else -1)
    # ---- autour du feu : vasque, canapés courbes, fauteuils
    cx, cz = -.9, -28.6
    lathe((cx, 0, cz), [(0, 0), (.42, 0), (.5, .03), (.62, .2), (.76, .36), (.79, .42), (.775, .45), (.74, .45), (.68, .40), (0, .36)], 'travertine', 72)
    with ctx(kind='vc'):
        r = random.Random(8)
        for i in range(46):
            a, d = r.uniform(0, TAU), r.uniform(0, .6) ** .8 * .8; ball((cx + math.cos(a) * d, .40 + r.uniform(0, .03), cz + math.sin(a) * d), r.uniform(.035, .07), 'char', 8, .7)
    point((cx, .72, cz), 95, '#FF7E2E', .22); point((cx, 1.2, cz), 40, '#FF9A50', .3)
    lathe((cx, 0, cz), [(0, .016), (2.95, .016), (2.98, .008), (2.985, 0)], 'rug_out', 96, smooth=60)
    curved_sofa(cx, cz, 2.15, 200, 340, 'boucle', [('velvet_blue', 212), ('terry_orange', 224), ('linen', 262), ('velvet_blue', 316), ('terry_orange', 328)])
    curved_sofa(cx, cz, 2.15, 120, 182, 'boucle', [('linen', 134), ('velvet_blue', 170)])
    armchair(cx + 2.15, cz + .55, .25, 'linen', 'walnut'); armchair(cx + 1.65, cz + 1.75, .82, 'linen', 'walnut')
    side_table(cx + 2.35, cz + 1.45); side_table(cx - 2.0, cz - 1.45)
    # ---- deux tables à l'écart
    for x, z in ((4.6, -31.6), (4.4, -24.6)):
        lathe((x, 0, z), [(0, 0), (.3, 0), (.31, .02), (.07, .06), (.05, .3), (.06, .68), (.2, .715), (.46, .72), (.475, .735), (.465, .75), (0, .75)], 'travertine', 56)
        for k in range(3): armchair(x + math.cos(k * 2.094 + .5) * .92, z + math.sin(k * 2.094 + .5) * .92, k * 2.094 + .5, 'boucle', 'walnut')
        lantern(x, .75, z, .55)
    for x, z, s in ((-3.9, -25.3, 1.15), (-3.6, -25.0, .8), (3.0, -29.9, 1.0), (-5.9, -30.6, 1.2), (1.9, -34.2, 1.1), (2.2, -34.0, .75), (-5.5, -22.7, 1.1), (2.55, -22.2, 1.05), (2.85, -22.45, .72), (-2.45, -21.6, 1.0)): lantern(x, 0, z, s)
    # ---- mur bas signé, haies de lavande, oliviers
    box((0, .72, -36.4), (9.2, 1.45, .36), 'travertine', .025, 3); box((0, 1.47, -36.4), (9.36, .06, .46), 'travertine', .015)
    M = Matrix.Translation((-.9, 0, .82)) @ wallM('z', -36.13); logo_word(M, .98, 'brass', depth=.04)
    area((-.9, .9, -36.155), (-.9, .9, -36.5), 12, 2.3, .5, HONEY, spread=180); area((0, .05, -35.7), (0, 1.0, -36.2), 60, 8.6, .06, HONEY)
    it = []
    for s in (-1, 1):
        for x0, x1, z0, z1 in ((4.9, 12.5, -36.6, -35.7), (8.2, 9.4, -34.6, -22.4)):
            box((s * (x0 + x1) / 2, .17, (z0 + z1) / 2), (x1 - x0, .36, z1 - z0), 'travertine', .02); box((s * (x0 + x1) / 2, .33, (z0 + z1) / 2), (x1 - x0 - .1, .06, z1 - z0 - .1), 'soil', 0)
            for k in range(int((x1 - x0) * (z1 - z0) * 13)):
                a = R.uniform(0, math.pi); w = R.uniform(.42, .62); it.append(((s * R.uniform(x0 + .15, x1 - .15), .34, R.uniform(z0 + .15, z1 - .15)), (math.cos(a) * w, 0, math.sin(a) * w), (R.uniform(-.12, .12), R.uniform(.5, .78), R.uniform(-.12, .12)), 2))
    cards(it)
    for i, (x, z, s) in enumerate(((-7.6, -38.2, 1.15), (6.9, -38.6, 1.25), (-3.0, -40.5, 1.0), (2.4, -41, 1.1), (-11.5, -33.5, 1.2), (11.4, -31.2, 1.15), (11.8, -24.5, 1.0), (-11.6, -26, 1.05))): olive(x, z, s, i)
    # ---- façade : l'arche de sortie, appliques
    for s in (-1, 1):
        box((s * 2.5, 2.2, F - .04), (.07, .42, .06), 'brass', .01, kind='vc'); cyl((s * 2.5, 2.2, F - .1), .032, .36, 'lamp_warm', 16, kind='emit')
        spot((s * 2.5, 2.44, F - .14), (s * 2.5, 6, F - .02), 40, HONEY, 90, .9); spot((s * 2.5, 1.96, F - .14), (s * 2.5, 0, F - .02), 34, HONEY, 90, .9)
    # flaques de lumière sous la pergola
    for x, z in ((-.9, -26.6), (-3.6, -29.5), (4.5, -31.6), (4.4, -24.6), (0, -22.6), (2.2, -33.6)): spot((x, 2.95, z), (x, 0, z), 62, HONEY, 95, .9, .1)


def curtain(x, z, s):
    """voilage noué au poteau"""
    bm = bmesh.new(); rows = []; NY, NW = 26, 34
    for i in range(NY + 1):
        y = 2.92 - 2.86 * i / NY; k = abs(y - 1.25) / 1.7; w = .13 + .5 * min(1, k) ** 1.25 * (1.0 if y > 1.25 else .55); am = .035 + .03 * min(1, k)
        rows.append([bm.verts.new(V(x + math.sin(j / NW * TAU * 5.5 + y * .4) * am * (1 if x < 0 else -1), y, z - s * (.02 + w * j / NW) + math.sin(y * 3 + j) * .003)) for j in range(NW + 1)])
    for a, b in zip(rows, rows[1:]):
        for j in range(NW): bm.faces.new((a[j], a[j + 1], b[j + 1], b[j]))
    from_bm(bm, 'voile', smooth=180, kind='vc'); lathe((x, 1.25, z - s * .085), [(.055, -.02), (.075, -.02), (.075, .02), (.055, .02), (.055, -.02)], 'brass', 24, kind='vc')


def lantern(x, y, z, s):
    with ctx(kind='vc'):
        w, h = .11 * s, .34 * s
        box((x, y + .012, z), (w * 2.2, .024, w * 2.2), 'bronze', .004); box((x, y + h, z), (w * 2.2, .02, w * 2.2), 'bronze', .004)
        lathe((x, y + h, z), [(w * .9, .01), (w * .4, .05 * s), (0, .06 * s)], 'bronze', 4); tube([(x - w * .5, y + h + .04 * s, z), (x, y + h + .16 * s, z), (x + w * .5, y + h + .04 * s, z)], .005, 'brass', 8)
        for a in (-1, 1):
            for b in (-1, 1): box((x + a * w, y + h / 2, z + b * w), (.012, h, .012), 'bronze', 0)
        cyl((x, y + .024 + h * .2, z), w * .42, h * .4, 'cream', 20)
    ball((x, y + .04 + h * .47, z), w * .17, 'flame', 10, 2.0, kind='emit'); point((x, y + .05 + h * .5, z), 3.4 * s, '#FF9A48', .03)


def olive(x, z, s, seed):
    r = random.Random(seed * 7 + 1); tips = []
    def branch(p, d, L, rad, lvl):
        pts = [Vector(p)]; d = Vector(d).normalized()
        for i in range(4):
            d = (d + Vector((r.uniform(-.3, .3), r.uniform(-.05, .22), r.uniform(-.3, .3)))).normalized(); pts.append(pts[-1] + d * L / 4)
        tube([tuple(q) for q in pts], rad, 'bark', (9, 7, 4, 3)[lvl], (2, 2, 1, 1)[lvl], taper=.58, kind='vc')
        if lvl >= 3: tips.extend((q, d) for q in pts[1:]); return
        if lvl == 2: tips.extend((q, d) for q in pts[2:])
        for k in range(3 if lvl else 4):
            a = r.uniform(0, TAU); nd = d * .75 + Vector((math.cos(a), r.uniform(.15, .75), math.sin(a))) * .8
            branch(pts[-1 - (k % 2)], nd, L * r.uniform(.6, .78), rad * .55, lvl + 1)
    branch((x, -.05, z), (r.uniform(-.15, .15), 1, r.uniform(-.1, .1)), 1.35 * s, .15 * s, 0)
    it = []
    for q, d in tips:
        for _ in range(2):
            a = r.uniform(0, TAU); u = Vector((math.cos(a), 0, math.sin(a))) * r.uniform(.4, .6) * s; h = (Vector(d) * .5 + Vector((r.uniform(-.7, .7), r.uniform(-.1, .8), r.uniform(-.7, .7)))).normalized() * r.uniform(.5, .75) * s
            it.append((tuple(q), tuple(u), tuple(h), 0))
    cards(it)
    spot((x, .1, z + 1.3), (x, 2.6 * s, z), 34, HONEY, 70, .9)


def build():
    hall()
    with ctx(zone='salon'): lounge()
    with ctx(zone='terrasse'): terrace()
