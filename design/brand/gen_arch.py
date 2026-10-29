#!/usr/bin/env python3
"""T0043 arch family (E, F): builds the marks from one arch silhouette cut by a Y-shaped gap
of constant width, so the gaps between sky and hills/pages never taper.

Usage: _ops/brand-venv/bin/python design/brand/gen_arch.py   (needs shapely)
Writes design/brand/concepts/{n-current-*,o-journal-window-*}.svg. Path order is
sky, sun, left, right; build_board.py treats the second path as the accent.
"""
from pathlib import Path
from shapely.geometry import LineString, MultiLineString, Point, Polygon
from shapely.ops import unary_union

OUT = Path(__file__).resolve().parent / 'concepts'
GAP = 9.0  # constant gap width, viewBox units (256 canvas)
L, R, TOP, BOT, RC = 56.0, 200.0, 27.0, 228.6, 9.1
JX, JY = 128.0, 152.0  # where the two horizon arms meet

PALETTES = {
    'calm': dict(sky='#2F5FE8', sun='#FFC247', near='#1A3787', far='#8DAEFF', page='#8DAEFF'),
    # Calm with a light aqua near hill: same luminance as the far hill, separated from it by hue.
    'aqua': dict(sky='#2F5FE8', sun='#FFC247', near='#66BCCB', far='#8DAEFF'),
    # Dusk: every colour sits at mid luminance (>= 2.6:1 on white and on neutral-900),
    # so the mark holds on light and dark without a reversed version.
    'dusk': dict(sky='#6D5DFC', sun='#FFC24B', near='#E8475F', far='#FB7D52'),
    # Evergreen: one cool hue in tones, with the sun (today) as the only warm colour.
    'evergreen': dict(sky='#0E8466', sun='#FF7A45', near='#0B6B57', far='#3FC59A', page='#16A37F'),
}


def cubic(p0, p1, p2, p3, n=48):
    pts = []
    for i in range(n + 1):
        t = i / n; u = 1 - t
        pts.append((u**3 * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t**3 * p3[0],
                    u**3 * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t**3 * p3[1]))
    return pts


def arch():
    top = cubic((L, 106.6), (L, 61.4), (88.2, TOP), (128, TOP)) + cubic((128, TOP), (167.8, TOP), (R, 61.4), (R, 106.6))[1:]
    br = Point(R - RC, BOT - RC).buffer(RC, 32).exterior.coords
    bl = Point(L + RC, BOT - RC).buffer(RC, 32).exterior.coords
    corner = lambda ring, cx, cy, qx, qy: [p for p in ring if (p[0] - cx) * qx >= -1e-9 and (p[1] - cy) * qy >= -1e-9]
    brq = sorted(corner(br, R - RC, BOT - RC, 1, 1), key=lambda p: -p[0])   # right side -> bottom
    blq = sorted(corner(bl, L + RC, BOT - RC, -1, 1), key=lambda p: -p[0])  # bottom -> left side
    return Polygon(top + brq + blq)


def gap(stem, width=GAP):
    left = [(30, 127.8)] + cubic((L, 126.3), (84.8, 124.6), (110.2, 133.6), (JX, JY))
    right = [(256 - x, y) for x, y in left]
    return MultiLineString([left, right, stem]).buffer(width / 2, 32)


def path_d(geom):
    polys = getattr(geom, 'geoms', [geom])
    rings = [r for poly in polys for r in [poly.exterior, *poly.interiors]]
    return ' '.join('M' + ' L'.join(f'{x:.1f} {y:.1f}' for x, y in r.simplify(0.04).coords[:-1]) + 'Z' for r in rings)


def pieces(stem, sun_c, sun_r, gap_w=GAP):
    """Sky (sun not yet removed), sun disc, left and right lower shapes."""
    parts = arch().difference(gap(stem, gap_w))
    ordered = sorted(parts.geoms, key=lambda g: g.centroid.y)
    rest = sorted(ordered[1:], key=lambda g: g.centroid.x)
    return ordered[0], Point(*sun_c).buffer(sun_r, 64), rest[0], rest[1]


def svg(title, body, vb='0 0 256 256', size=256):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" width="{size}" height="{size}"><title>{title}</title>{body}</svg>\n'


def build(name, title, stem, pal, one_tone=False):
    sky, sun, left, right = pieces(stem, sun_at[name][:2], sun_at[name][2])
    page = pal.get('page', pal['near'])
    fills = [(pal['sky'], sky.difference(sun)), (pal['sun'], sun), (page if one_tone else pal['near'], left), (page if one_tone else pal['far'], right)]
    body = ''.join(f'<path fill="{c}" d="{path_d(g)}"/>' for c, g in fills)
    (OUT / name).write_text(svg(title, body))


# E: the left hill's edge flows into a path that curves right between the hills.
STEM_E = cubic((JX, JY), (145, 172), (156.9, 196.4), (161.7, 228.6)) + [(163.2, 245)]
# F: a straight spine between two open pages.
STEM_F = [(JX, JY), (JX, 245)]
if __name__ == '__main__':
    NAMES = {'calm': ('n-current-recolour-v2.svg', 'o-journal-window-v6.svg'),
             'aqua': ('n-current-aqua-v1.svg', None),
             'dusk': ('n-current-dusk-v1.svg', 'o-journal-window-dusk-v1.svg'),
             'evergreen': ('n-current-evergreen-v1.svg', 'o-journal-window-evergreen-v1.svg')}
    sun_at = {}
    for pal_name, pal in PALETTES.items():
        e, f = NAMES[pal_name]
        sun_at[e] = (128, 82.7, 22.7)
        sun_at[f] = (128, 82, 24)
        build(e, f'Current ({pal_name})', STEM_E, pal)
        if f:
            build(f, f'Journal window ({pal_name})', STEM_F, pal, one_tone=True)
        print(e, f)
    # Final options (2026-10-14): calm sky and sun, both lower shapes in one light tone.
    for name, title, stem, sun, tone in (
            ('n-current-light-both-v1.svg', 'Current, periwinkle hills', STEM_E, (128, 82.7, 22.7), '#8DAEFF'),
            ('n-current-aqua-both-v1.svg', 'Current, aqua hills', STEM_E, (128, 82.7, 22.7), '#66BCCB'),
            ('o-journal-window-aqua-v1.svg', 'Journal window, aqua pages', STEM_F, (128, 82, 24), '#66BCCB')):
        sun_at[name] = sun
        build(name, title, stem, dict(PALETTES['calm'], page=tone), one_tone=True)
        print(name)
