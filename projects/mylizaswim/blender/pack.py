"""Met les zones cuites au format du site : maillages quantifiés (compressés ensuite par pack.mjs), cartes de lumière en WebP, matières en JSON.

Usage : python pack.py <dossier de cuisson> <assets/world>   puis   node pack.mjs <dossier de cuisson> <assets/world>
"""
import sys, os, json, re
import numpy as np
from PIL import Image
from scipy import ndimage as nd

SRC, DST = sys.argv[1], sys.argv[2]; os.makedirs(DST, exist_ok=True)
ZONES = ['salon', 'hall', 'pool', 'terrasse']
doc = {'materials': {}, 'zones': {}, 'parts': []}; blobs = {z: [] for z in ZONES}

for zone in ZONES:
    p = os.path.join(SRC, f'raw_{zone}.npz')
    if not os.path.exists(p): print('absent', zone); continue
    Z = np.load(p, allow_pickle=True); kinds = sorted({k.split('__')[0] for k in Z}); info = {}
    vcs = [Z[k + '__light'] for k in kinds if k in ('vc', 'cut')]
    info['vs'] = vs = float(np.percentile(np.concatenate(vcs).max(1), 99.6)) if vcs else 1.0
    if 'lm' in kinds:
        px = np.load(os.path.join(SRC, f'lm_{zone}.npy')); rgb = np.maximum(px[..., :3], 0); m = px[..., 3] > .5
        ls = float(np.percentile(rgb.max(-1)[m], 99.7)); info['ls'] = ls
        idx = nd.distance_transform_edt(~m, return_distances=False, return_indices=True); rgb = rgb[idx[0], idx[1]]
        x = np.sqrt(np.clip(rgb / ls, 0, 1)); x += (np.random.default_rng(1).random(x.shape[:2])[..., None] - .5) / 255
        im = Image.fromarray(np.clip(np.round(x * 255), 0, 255).astype(np.uint8)[::-1]); f = f'lm_{zone}.webp'; im.save(os.path.join(DST, f), quality=88, method=6)
        info['lm'] = f; print(f'{f} échelle {ls:.2f} {os.path.getsize(os.path.join(DST, f)) // 1024} Ko')
    doc['zones'][zone] = info
    for kind in kinds:
        g = lambda n: Z[f'{kind}__{n}']
        pos, nrm, tri, toid, uv, uv1, light, meta = (g(n) for n in ('pos', 'nrm', 'tri', 'toid', 'uv', 'uv1', 'light', 'meta')); light = np.maximum(light, 0).copy()
        grain = np.array([int(np.argmax(b)) if max(b) > 1.25 * sorted(b)[1] else 3 for b in meta[:, 3]], np.uint16)
        if kind in ('vc', 'cut'):     # sommets enfouis dans un autre objet : jamais plus sombres que 30 % de la médiane de leur objet
            lo = np.zeros(len(pos), np.int64); lo[tri.ravel()] = np.repeat(toid, 3); lum = light.max(1); order = np.argsort(lo, kind='stable'); cut = np.searchsorted(lo[order], np.arange(len(meta) + 1))
            med = np.array([np.median(lum[order[a:b]]) if b > a else 0 for a, b in zip(cut, cut[1:])]); fl = med[lo] * .3
            k = np.where(lum < fl, (fl + 1e-5) / (lum + 1e-5), 1)[:, None]; tint = np.where(lum[:, None] < 1e-3, np.array([1, .85, .7]) * fl[:, None], light * np.minimum(k, 1e3)); light = np.where((lum < fl)[:, None], np.minimum(tint, fl[:, None]), light).astype(np.float32)
        keys = {}
        for i, (mat, grp, rot, box) in enumerate(meta): keys.setdefault((mat, grp), []).append(i)
        for (mat, grp), ids in keys.items():
            T = tri[np.isin(toid, ids)]; O = np.repeat(toid[np.isin(toid, ids)], 3); L = T.ravel(); P = pos[L]
            mn = P.min(0); ext = float(max((P.max(0) - mn).max(), 1e-3)); qp = np.round((P - mn) / ext * 65535).astype(np.uint16)
            qn = np.round(nrm[L] * 127).astype(np.int8); hasuv = mat in ('foliage', 'onyx', 'sky_slit'); qu = np.round(np.clip(uv[L], 0, 1) * 65535).astype(np.uint16) if hasuv else np.zeros((len(L), 2), np.uint16)
            q1 = np.round(np.clip(uv1[L], 0, 1) * 65535).astype(np.uint16) if kind == 'lm' else np.zeros((len(L), 2), np.uint16)
            row = np.concatenate([qp.astype(np.int32), qn.astype(np.int32), qu.astype(np.int32), q1.astype(np.int32), grain[O][:, None].astype(np.int32)], 1)
            _, first, inv = np.unique(row, axis=0, return_index=True, return_inverse=True); inv = inv.ravel(); nv = len(first)
            c = np.zeros((nv, 3)); cnt = np.zeros(nv); np.add.at(c, inv, light[L]); np.add.at(cnt, inv, 1); c /= cnt[:, None]
            streams = {'p': np.concatenate([qp[first], grain[O][first][:, None]], 1).astype('<u2'), 'n': np.concatenate([qn[first], np.zeros((nv, 1), np.int8)], 1)}
            if kind == 'lm': streams['l'] = q1[first].astype('<u2')
            elif kind != 'emit': streams['c'] = np.concatenate([np.round(np.sqrt(np.clip(c / vs, 0, 1)) * 255), np.full((nv, 1), 255)], 1).astype(np.uint8)
            if hasuv: streams['u'] = qu[first].astype('<u2')
            blobs[zone].append((streams, inv.astype('<u4')))
            doc['parts'].append(dict(z=zone, m=mat, g=grp, k=kind, nv=nv, ni=len(inv), min=[round(float(v), 5) for v in mn], ext=round(ext, 6), size=[round(float(v), 3) for v in P.max(0) - mn]))

os.makedirs(os.path.join(SRC, 'pack'), exist_ok=True); j = 0
for zone in ZONES:
    for streams, idx in blobs[zone]:
        for k, a in streams.items(): a.tofile(os.path.join(SRC, 'pack', f'{j}.{k}'))
        idx.tofile(os.path.join(SRC, 'pack', f'{j}.i')); doc['parts'][j]['s'] = ''.join(streams); j += 1
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'build.py')).read(); ns = {}; exec('M = dict\n' + src[src.index('MATS = {'):src.index('\n}\n', src.index('MATS = {')) + 3], ns); used = {p['m'] for p in doc['parts']}
doc['materials'] = {k: v for k, v in ns['MATS'].items() if k in used}
json.dump(doc, open(os.path.join(SRC, 'pack', 'world.json'), 'w'), separators=(',', ':')); print(len(doc['parts']), 'maillages,', sum(p['nv'] for p in doc['parts']), 'sommets,', sum(p['ni'] for p in doc['parts']) // 3, 'triangles')
