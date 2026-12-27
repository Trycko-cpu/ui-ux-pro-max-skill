"""Mot-symbole MYLIZA SWIM redessiné au propre, d'après les proportions du logo d'Emmy.

Le fichier d'origine (logo-full.svg) est une vectorisation automatique : bords tremblés et « SWIM » illisible en petit.
Ici, MYLIZA garde ses formes exactes, en géométrie nette ; SWIM est justifié sous le mot, à une taille lisible.

  MLS_FONT=inter600.ttf python brand.py assets/img     écrit logo-word.svg (blanc + orange) et logo-word-blue.svg
Utilisé aussi par scene.py pour les enseignes.
"""
import math
import os
import sys

BOX = (112.2, 612.0, 447.0, 741.0)      # boîte du mot-symbole dans le repère du logo
T, B = 612.0, 686.0


def sym(c, pts):
    """moitié droite (haut -> bas) recopiée à gauche"""
    return [(c + x, y) for x, y in pts] + [(c - x, y) for x, y in reversed(pts)]


def letters():
    m = [(12.4, T), (32.6, T), (41.4, B), (24.4, B), (19.4, 647.5), (5.9, B)]
    y = [(10.7, T), (29.2, T), (9.3, 654.5), (9.3, B)]
    a = [(8.8, T), (35.2, B), (16.6, B), (11.9, 673.0)]
    return [
        [sym(153.7, m) + [(153.7 - 12.4, T), (153.7, 649.5)]],
        [sym(220.6, y) + [(220.6, 635.0)]],
        [[(253.4, T), (271.8, T), (271.8, 668.6), (295.8, 668.6), (295.8, B), (253.4, B)]],
        [[(301.2, T), (319.6, T), (319.6, B), (301.2, B)]],
        [[(325.9, T), (373.6, T), (373.6, 615.6), (353.4, 668.6), (373.9, 668.6), (373.9, B), (325.7, B), (325.7, 682.4), (346.2, 629.4), (325.9, 629.4)]],
        [sym(411.6, a), [(411.6, 639.0), (417.6, 657.6), (405.6, 657.6)]],
    ]


def clean(p):
    out = []
    for q in p:
        if not out or math.dist(q, out[-1]) > 1e-6:
            out.append(q)
    return out[:-1] if math.dist(out[0], out[-1]) < 1e-6 else out


def rounded(p, r=2.4, n=4):
    """coins adoucis, comme dans le logo"""
    p = clean(p)
    out = []
    for i, c in enumerate(p):
        a, b = p[i - 1], p[(i + 1) % len(p)]
        la, lb = math.dist(a, c), math.dist(b, c)
        k = min(r, la * .45, lb * .45)
        u = (c[0] + (a[0] - c[0]) * k / la, c[1] + (a[1] - c[1]) * k / la)
        v = (c[0] + (b[0] - c[0]) * k / lb, c[1] + (b[1] - c[1]) * k / lb)
        for j in range(n + 1):
            t = j / n
            out.append(tuple((1 - t) ** 2 * u[d] + 2 * (1 - t) * t * c[d] + t * t * v[d] for d in (0, 1)))
    return out


def myliza():
    return [rounded(p, 2.4 if i == 0 else 1.6) for l in letters() for i, p in enumerate(l)]


# W et M dessinés à la main (hauteur 1, y vers le haut) : ceux de la police se recoupent, ce qui troue les volumes
OWN = {
    'W': [(0, 1), (.165, 1), (.405, .25), (.63, 1), (.79, 1), (1.015, .25), (1.255, 1), (1.42, 1), (1.10, 0), (.935, 0), (.71, .735), (.485, 0), (.32, 0)],
    'M': [(0, 0), (0, 1), (.20, 1), (.565, .335), (.93, 1), (1.13, 1), (1.13, 0), (.97, 0), (.97, .70), (.635, .09), (.495, .09), (.16, .70), (.16, 0)],
}


def swim(y0=713.0, y1=741.0, x0=113.5, x1=446.0):
    """SWIM : contours de la police du site, justifiés sur la largeur de MYLIZA"""
    from fontTools.pens.recordingPen import DecomposingRecordingPen
    from fontTools.ttLib import TTFont
    f = TTFont(os.environ['MLS_FONT'])
    gs, cm, cap = f.getGlyphSet(), f.getBestCmap(), f['OS/2'].sCapHeight
    k = (y1 - y0) / cap
    shapes = []
    for ch in 'SWIM':
        if ch in OWN:
            shapes.append(([[(x * cap, y * cap) for x, y in OWN[ch]]], 0, max(x for x, _ in OWN[ch]) * cap))
            continue
        pen = DecomposingRecordingPen(gs)
        gs[cm[ord(ch)]].draw(pen)
        subs, cur = [], []
        for op, a in pen.value:
            if op == 'moveTo':
                cur = [a[0]]
            elif op == 'lineTo':
                cur.append(a[0])
            elif op == 'qCurveTo':
                pts, p0 = list(a), cur[-1]
                for i, c in enumerate(pts[:-1]):
                    e = pts[-1] if i == len(pts) - 2 else ((c[0] + pts[i + 1][0]) / 2, (c[1] + pts[i + 1][1]) / 2)
                    for t in (.25, .5, .75, 1):
                        cur.append(tuple((1 - t) ** 2 * p0[q] + 2 * (1 - t) * t * c[q] + t * t * e[q] for q in (0, 1)))
                    p0 = e
            elif op in ('closePath', 'endPath') and len(cur) > 2:
                subs.append(clean(cur))
        xs = [p[0] for s in subs for p in s]
        shapes.append((subs, min(xs), max(xs)))
    free = (x1 - x0) - sum(b - a for _, a, b in shapes) * k
    x, out = x0, []
    for subs, a, b in shapes:
        out += [[(x + (p[0] - a) * k, y1 - p[1] * k) for p in s] for s in subs]
        x += (b - a) * k + free / 3
    return out


def path(subs):
    return ''.join('M' + 'L'.join(f'{x:.1f} {y:.1f}' for x, y in s) + 'Z' for s in subs)


if __name__ == '__main__':
    x0, y0, x1, y1 = BOX
    for name, a, b in (('logo-word', '#FFFFFF', '#F2935F'), ('logo-word-blue', '#2F39DA', '#D4713D')):
        svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x0} {y0} {x1 - x0:.1f} {y1 - y0:.1f}" fill-rule="evenodd">'
               f'<path fill="{a}" d="{path(myliza())}"/><path fill="{b}" d="{path(swim())}"/></svg>')
        open(os.path.join(sys.argv[1], name + '.svg'), 'w').write(svg)
        print(name, len(svg), 'octets')
