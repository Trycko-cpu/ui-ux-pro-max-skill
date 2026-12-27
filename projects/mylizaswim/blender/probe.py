"""Panoramas de reflets : une image nette et quatre de plus en plus floues (surfaces mates), empilées dans un seul WebP.

Usage : python probe.py <dossier de cuisson> <assets/world>   (après build.py probes et pack.mjs : complète world.json)
Disposition 1024x640 : les 512 lignes du haut = image nette ; en bas, 4 vignettes 256x128. Valeur = (pixel)³ × échelle.
"""
import json, os, sys
import numpy as np
from PIL import Image

SRC, DST = sys.argv[1], sys.argv[2]
ROUGH = (.17, .42, .68, .94)


def grid(w, h):
    u, v = (np.arange(w) + .5) / w, (np.arange(h) + .5) / h
    az, el = np.meshgrid((u - .5) * 2 * np.pi, (v - .5) * np.pi)
    d = np.stack([np.cos(el) * np.sin(az), np.sin(el), -np.cos(el) * np.cos(az)], -1).reshape(-1, 3)
    return d.astype(np.float32), np.cos(el).ravel().astype(np.float32)


def shrink(a, w, h):
    f = a.shape[1] // w
    return a.reshape(h, f, w, f, 3).mean((1, 3))


def blur(a, rough):
    """moyenne pondérée par le lobe GGX autour de chaque direction"""
    w = 256 if rough < .3 else 128
    src = shrink(a, w, w // 2).reshape(-1, 3)
    L, area = grid(w, w // 2)
    out, _ = grid(128, 64)
    al2 = rough ** 4
    res = np.empty((len(out), 3), np.float32)
    for i in range(0, len(out), 1024):
        c = np.clip(out[i:i + 1024] @ L.T, 0, 1)
        nh2 = (1 + c) / 2
        k = al2 / (nh2 * (al2 - 1) + 1) ** 2 * c * area
        res[i:i + 1024] = k @ src / k.sum(1, keepdims=True)
    return res.reshape(64, 128, 3)


def up(a, w, h):
    return np.stack([np.asarray(Image.fromarray(a[..., c]).resize((w, h), Image.BICUBIC)) for c in range(3)], -1)


p = os.path.join(DST, 'world.json')
doc = json.load(open(p))
rng = np.random.default_rng(2)
for z in ('salon', 'hall', 'pool', 'terrasse'):
    f = os.path.join(SRC, f'probe_{z}.npy')
    if not os.path.exists(f):
        print('absent', z)
        continue
    a = np.maximum(np.load(f), 0).astype(np.float32)      # première ligne = bas
    ps = float(np.clip(np.percentile(a.max(-1), 99.85), 1, 14))
    a = np.minimum(a, ps * 3)
    out = np.zeros((640, 1024, 3), np.float32)
    out[128:] = a
    for i, r in enumerate(ROUGH):
        out[:128, i * 256:(i + 1) * 256] = np.maximum(up(blur(a, r), 256, 128), 0)
    x = np.cbrt(np.clip(out / ps, 0, 1)) + (rng.random((640, 1024, 1)) - .5) / 255
    q = os.path.join(DST, f'probe_{z}.webp')
    Image.fromarray(np.clip(np.round(x * 255), 0, 255).astype(np.uint8)[::-1]).save(q, quality=88, method=6)
    doc['zones'][z]['ps'] = round(ps, 4)
    print(z, 'échelle', round(ps, 2), os.path.getsize(q) // 1024, 'Ko')
json.dump(doc, open(p, 'w'), separators=(',', ':'))
