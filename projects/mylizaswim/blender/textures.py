"""Matières du site : raccords invisibles, reliefs (normal maps), caustiques et feuillages.

Usage : python textures.py <dossier des images sources> <assets/tex>
Sources attendues : travertine, limestone, walnut, zellige, onyx, sky (.png)
"""
import os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as nd

SRC, DST = sys.argv[1], sys.argv[2]
os.makedirs(DST, exist_ok=True)
rng = np.random.default_rng(7)


def load(n, size):
    return np.asarray(Image.open(os.path.join(SRC, n + '.png')).convert('RGB').resize(size, Image.LANCZOS), np.float32) / 255


def save(a, n, q=86):
    p = os.path.join(DST, n + '.webp')
    Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(p, quality=q, method=6)
    print(f'{n:18s} {a.shape[1]}x{a.shape[0]}  {os.path.getsize(p) // 1024} Ko')


def flatten(a, s):
    """retire les grandes variations de lumière de la photo (sinon la répétition se voit)"""
    low = np.stack([nd.gaussian_filter(a[..., c], s, mode='wrap') for c in range(3)], -1)
    return np.clip(a - low + a.mean((0, 1)), 0, 1)


def seamless(a, band=.12):
    """raccord : fondu avec l'image décalée d'une demi-tuile, sur une bande au bord"""
    h, w = a.shape[:2]
    for ax, n in ((0, h), (1, w)):
        b = np.roll(a, n // 2, ax)
        d = np.minimum(np.arange(n), np.arange(n)[::-1]) / (n * band)
        k = np.clip(d, 0, 1); k = k * k * (3 - 2 * k)
        a = a * (k[:, None, None] if ax == 0 else k[None, :, None]) + b * (1 - (k[:, None, None] if ax == 0 else k[None, :, None]))
    return a


def normal(h, strength):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength
    n = np.stack([-dx, dy, np.ones_like(h)], -1)   # Y vers le haut (convention OpenGL / three.js)
    return n / np.linalg.norm(n, axis=-1, keepdims=True) * .5 + .5


gray = lambda a: a @ np.array([.3, .59, .11], np.float32)

t = seamless(flatten(load('travertine', (1024, 1024)), 160)); save(t, 'travertine', 84)
g = gray(t); save(normal(nd.gaussian_filter(np.minimum(g - nd.gaussian_filter(g, 12, mode='wrap'), .02), .8, mode='wrap'), 9)[::2, ::2], 'travertine-n', 82)
t = seamless(flatten(load('limestone', (1024, 1024)), 120)); save(t, 'limestone', 82)
g = gray(t); save(normal(nd.gaussian_filter(g - nd.gaussian_filter(g, 10, mode='wrap'), 1, mode='wrap'), 6)[::2, ::2], 'limestone-n', 80)
t = seamless(flatten(load('walnut', (1024, 1024)), 200), .1); save(np.clip(t * 1.25, 0, 1), 'walnut', 84)
g = gray(t); save(normal(nd.gaussian_filter(g, .8, mode='wrap'), 7)[::2, ::2], 'walnut-n', 80)

# zellige : la grille 8 x 8 est régulière ; chaque carreau reçoit sa propre inclinaison, comme un émail fait main
z = load('zellige', (1024, 1024)); save(np.clip(z * 1.15, 0, 1), 'zellige', 84)
N = 512; T = N // 8
yy, xx = np.mgrid[0:N, 0:N]
u, v = (xx % T) / T - .5, (yy % T) / T - .5
tx, ty = rng.normal(0, .05, (8, 8)), rng.normal(0, .05, (8, 8))
edge = np.maximum(np.abs(u), np.abs(v))
h = -np.clip((edge - .44) / .06, 0, 1) ** 2 * .6 + tx[yy // T, xx // T] * u * 2 + ty[yy // T, xx // T] * v * 2
wob = nd.gaussian_filter(rng.normal(0, 1, (N, N)), 9, mode='wrap'); wob /= wob.std()
save(normal(nd.gaussian_filter(h, 1.0, mode='wrap') + wob * .02, 5.5), 'zellige-n', 86)

o = load('onyx', (1024, 1536)); m = 40
save(np.asarray(Image.fromarray((o[m:-m, m:-m] * 255).astype(np.uint8)).resize((1024, 1536), Image.LANCZOS), np.float32) / 255, 'onyx', 82)

# ciel : bandes noires éventuelles retirées
s = Image.open(os.path.join(SRC, 'sky.png')).convert('RGB'); a = np.asarray(s.resize((s.width // 4, s.height // 4)), np.float32)
rows = np.where(a.mean((1, 2)) > 12)[0]; print('ciel : lignes utiles', rows[0], rows[-1], 'sur', a.shape[0])
s.resize((2048, 878), Image.LANCZOS).save(os.path.join(DST, 'sky.webp'), quality=88, method=6)
print('sky', os.path.getsize(os.path.join(DST, 'sky.webp')) // 1024, 'Ko')

# tissu bouclé / éponge : relief
N = 512
b = np.zeros((N, N), np.float32)
for sg, am in ((1.4, 1), (3, 1.2)):
    n = nd.gaussian_filter(rng.normal(0, 1, (N, N)), sg, mode='wrap'); b += am * np.abs(n / n.std())
save(normal(nd.gaussian_filter(b, .7, mode='wrap'), 1.1), 'boucle-n', 82)

# caustiques : photons réfractés par une houle périodique, déposés sur le fond (tuile sans couture)
N = 512; K = 6
f = np.zeros((N * 2, N * 2)); M = N * 2
yy, xx = np.mgrid[0:M, 0:M] / M * 2 * np.pi
for _ in range(46):
    kx, ky = rng.integers(-7, 8, 2)
    k = np.hypot(kx, ky)
    if k < 2 or k > 8: continue
    f += np.sin(kx * xx + ky * yy + rng.uniform(0, 6.28)) / k ** 1.35
f /= f.std()
gx = (np.roll(f, -1, 1) - np.roll(f, 1, 1)) * M / 4 / np.pi; gy = (np.roll(f, -1, 0) - np.roll(f, 1, 0)) * M / 4 / np.pi
H = np.zeros((N, N))
jj, ii = np.mgrid[0:M, 0:M] / M
for amp in (.0066, .0078):
    for ox, oy in ((0, 0), (.33, .66), (.66, .33), (.5, .1), (.1, .5), (.8, .8)):
        px = ((ii + ox / M) - gx * amp) % 1; py = ((jj + oy / M) - gy * amp) % 1
        H += np.histogram2d((py * N).ravel(), (px * N).ravel(), bins=N, range=((0, N), (0, N)))[0]
H = nd.gaussian_filter(H, .8, mode='wrap'); H /= H.mean()
c = np.clip((H - .55) / 4.2, 0, 1) ** .8
save(np.repeat(c[..., None], 3, 2).astype(np.float32), 'caustics', 88)

# feuillages : trois colonnes (olivier, liane retombante, lavande), découpés par transparence
W, HH, S = 1536, 1024, 2
im = Image.new('RGBA', (W * S, HH * S), (70, 84, 52, 0)); d = ImageDraw.Draw(im)


def leaf(x, y, ang, L, w, col):
    pts = []
    for sgn in (1, -1):
        r = np.linspace(0, 1, 14) if sgn == 1 else np.linspace(1, 0, 14)
        for q in r:
            hw = w * np.sin(np.pi * q ** .8) * sgn
            pts.append((x + np.cos(ang) * L * q - np.sin(ang) * hw, y + np.sin(ang) * L * q + np.cos(ang) * hw))
    d.polygon(pts, fill=(*col, 255))
    d.line([(x, y), (x + np.cos(ang) * L * .92, y + np.sin(ang) * L * .92)], fill=(*[min(255, int(v * 1.28)) for v in col], 255), width=2 * S)


def shade(c, k): return tuple(int(np.clip(v * k, 0, 255)) for v in c)


C = 512 * S
for k in range(3):   # olivier : trois rameaux en éventail
    a = -np.pi / 2 + (k - 1) * .27
    for q in np.linspace(.04, 1, 17):
        x, y = C / 2 + np.cos(a + (k - 1) * q * .2) * q * C * .8, HH * S * .98 + np.sin(a) * q * C * 1.5
        if q > .04: d.line([(px, py), (x, y)], fill=(92, 78, 58, 255), width=5 * S)
        px, py = x, y
        for sd in (1, -1):
            leaf(x, y, a + sd * rng.uniform(.5, 1.0), rng.uniform(80, 125) * S, 13 * S, shade((104, 122, 82) if rng.random() > .35 else (152, 164, 132), rng.uniform(.75, 1.15)))
for k in range(4):   # liane : feuilles en cœur qui descendent
    x = C + C * (.2 + .2 * k); y = 6 * S; L = rng.uniform(.62, .97) * HH * S
    while y < L:
        nx = x + rng.uniform(-9, 9) * S; ny = y + 36 * S
        d.line([(x, y), (nx, ny)], fill=(70, 84, 46, 255), width=3 * S); x, y = nx, ny
        for sd in (1, -1):
            leaf(x, y, np.pi / 2 + sd * rng.uniform(.5, 1.25), rng.uniform(42, 70) * S * (1.1 - .5 * y / L), 19 * S * (1.1 - .5 * y / L), shade((74, 104, 54), rng.uniform(.7, 1.3)))
for k in range(26):  # lavande
    x0 = 2 * C + C * rng.uniform(.27, .73); a = -np.pi / 2 + (x0 / C - 2.5) * .9; L = rng.uniform(.55, .93) * HH * S
    x1, y1 = x0 + np.cos(a) * L, HH * S + np.sin(a) * L
    d.line([(x0, HH * S), (x1, y1)], fill=(108, 124, 88, 255), width=3 * S)
    for q in np.linspace(.62, 1, 15):
        x, y = x0 + np.cos(a) * L * q, HH * S + np.sin(a) * L * q; r = (7 + 6 * np.sin((q - .62) / .38 * np.pi)) * S
        d.ellipse([x - r, y - r, x + r, y + r], fill=(*shade((112, 98, 178), rng.uniform(.7, 1.25)), 255))
    leaf(x0, HH * S, a + rng.uniform(-.4, .4), 260 * S, 6 * S, shade((116, 132, 98), rng.uniform(.8, 1.1)))
im = im.resize((W, HH), Image.LANCZOS)
al = np.asarray(im).copy(); mask = al[..., 3] > 8
idx = nd.distance_transform_edt(~mask, return_distances=False, return_indices=True)
al[..., :3] = al[..., :3][idx[0], idx[1]]      # la couleur déborde sous la transparence : pas de liseré
Image.fromarray(al).save(os.path.join(DST, 'foliage.webp'), quality=84, method=6, exact=True)
print('foliage', os.path.getsize(os.path.join(DST, 'foliage.webp')) // 1024, 'Ko')
