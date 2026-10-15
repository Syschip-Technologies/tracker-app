#!/usr/bin/env python3
"""T0043 brand kit masters for the chosen mark (F, Journal window).

Usage: _ops/brand-venv/bin/python design/brand/gen_kit.py   (needs shapely, fonttools, uharfbuzz)
Writes design/brand/final/*.svg. Geometry comes from gen_arch.py; the wordmark is Varela Round 400
(design/brand/fonts, SIL OFL 1.1) shaped with HarfBuzz and outlined, so no font ships with the logo.

Outputs
  mark, mark-mono, mark-small, mark-small-mono  the symbol (small = 16-32px cut: wider gaps); mono = sun as a hole
  wordmark, lockup-horizontal(-dark), lockup-stacked(-dark)
  icon-ios, icon-ios-dark, icon-ios-tinted       1024 tiles
  android-foreground, android-monochrome          adaptive layers (108dp canvas; background is plain white)
  notification                                    24dp white silhouette (ic_stat_notify)
  splash                                          splash icon canvas (288dp: white tile + mark; background SPLASH_BG)
  email-header(-dark)                             lockup with the wider email gap
  store-icon, og-image, play-feature              512 store icon, 1200x630 share image, 1024x500 Play feature graphic
  web/*                                           square sources for public/ rasters (favicon 16/32/48,
                                                  apple-touch 180 on white, icon 192/512 transparent)
"""
from io import BytesIO
from pathlib import Path

import uharfbuzz as hb
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from shapely.geometry import Point
from shapely.ops import unary_union

from gen_arch import STEM_F, path_d, pieces

HERE = Path(__file__).resolve().parent
OUT = HERE / 'final'
FONT = HERE / 'fonts/VarelaRound-Regular.ttf'  # Varela Round 400 (owner, 2026-10-14)

# Sky is the app primary (Tailwind blue-600) so the logo and the active Today tab match exactly.
SKY, PAGE, SUN = '#155DFC', '#66BCCB', '#FFC247'  # F4: aqua pages (owner, 2026-10-14)
INK, PAPER, NIGHT = '#0F172B', '#FFFFFF', '#0F172B'  # wordmark ink = slate-900; dark tiles use the same
# Ground of every light tile (owner, 2026-10-15): a top-to-bottom light sky gradient instead of flat white, so the
# mark sits in its pill, squircle or circle as in a sky rather than on a white card. Mirrored in AuthSplash.vue
# and the Android ic_launcher_background drawable.
TILE_SKY = ('#DFE9FF', '#B5CBFF')


def sky_fill(gid='tile-sky'):
    """(defs, fill) for a TILE_SKY gradient on any shape (objectBoundingBox units)."""
    top, bottom = TILE_SKY
    return (f'<defs><linearGradient id="{gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{top}"/>'
            f'<stop offset="1" stop-color="{bottom}"/></linearGradient></defs>', f'url(#{gid})')
BOX = (56, 27, 144, 201.6)  # tight bounds of the mark in the 256 design canvas

REGULAR = dict(sun=(128, 82, 24), gap=9)
SMALL = dict(sun=(128, 82, 24), gap=14)  # wider gaps only; the sun keeps its proportion


def shapes(cut):
    sky, sun, left, right = pieces(STEM_F, cut['sun'][:2], cut['sun'][2], cut['gap'])
    return sky, sun, left, right


def colour_layers(cut=REGULAR):
    """(fill, geometry) pairs in paint order, in the 256 design units."""
    sky, sun, left, right = shapes(cut)
    return [(SKY, sky.difference(sun)), (SUN, sun), (PAGE, left), (PAGE, right)]


def colour_body(cut=REGULAR):
    return ''.join(f'<path fill="{c}" d="{path_d(g)}"/>' for c, g in colour_layers(cut))


def mono_shape(cut=REGULAR):
    sky, sun, left, right = shapes(cut)
    # One colour: the sun is an empty hole, so whatever sits behind the mark shows through it.
    return unary_union([sky.difference(sun), left, right])


def mono_body(cut=REGULAR, fill='currentColor'):
    return f'<path fill="{fill}" fill-rule="evenodd" d="{path_d(mono_shape(cut))}"/>'


def placement(x, y, h):
    """(scale, dx, dy) mapping the mark's tight box to height h with its top-left at (x, y)."""
    s = h / BOX[3]
    return s, x - s * BOX[0], y - s * BOX[1]


def place(body, x, y, h):
    """Mark body (256 design units) scaled so its tight box is h tall with its top-left at (x, y)."""
    s, dx, dy = placement(x, y, h)
    return f'<g transform="translate({dx:.2f} {dy:.2f}) scale({s:.5f})">{body}</g>'


def centred(size, mark_h):
    """(x, y, h) that centres the mark, mark_h of the canvas tall, on a square canvas."""
    h = size * mark_h
    return (size - mark_width(h)) / 2, (size - h) / 2, h


def circle_lift():
    """Fraction of the mark height its smallest enclosing circle sits below the box centre (about 5%):
    the arch narrows at the top while the base corners reach out."""
    import shapely
    centre = shapely.minimum_bounding_circle(unary_union([g for _, g in colour_layers()])).centroid.y
    return (centre - (BOX[1] + BOX[3] / 2)) / BOX[3]


def circle_centred(size, mark_h):
    """centred() for circular masks (owner, 2026-10-14): centres the mark's enclosing circle instead of its
    box, so the base corners are no closer to the edge than the top of the arch."""
    x, y, h = centred(size, mark_h)
    return x, y - circle_lift() * h, h


def mass_lift():
    """Fraction of the mark height its area centroid sits below the box centre (about 3%): the round top
    holds less ink than the square base, so a box-centred mark looks low in a tile."""
    centre = unary_union([g for _, g in colour_layers()]).centroid.y
    return (centre - (BOX[1] + BOX[3] / 2)) / BOX[3]


def optical_centred(size, mark_h):
    """centred() for square and squircle tiles (owner, 2026-10-15): centres the mark's visual mass instead of
    its box. Mirrored in AuthSplash.vue as a translate of the same fraction."""
    x, y, h = centred(size, mark_h)
    return x, y - mass_lift() * h, h


def mark_width(h):
    return h * BOX[2] / BOX[3]


def wordmark(text='All My Days', tracking=0.0):
    """Outlined wordmark: (path d in font units with y down, width, cap height)."""
    inst = TTFont(FONT)
    buf = BytesIO(); inst.save(buf)
    upm, cap = inst['head'].unitsPerEm, inst['OS/2'].sCapHeight
    hbf = hb.Font(hb.Face(buf.getvalue()))
    b = hb.Buffer(); b.add_str(text); b.guess_segment_properties()
    hb.shape(hbf, b, {})
    glyphs, order = inst.getGlyphSet(), inst.getGlyphOrder()
    pen = SVGPathPen(glyphs)
    x = 0
    for info, pos in zip(b.glyph_infos, b.glyph_positions):
        glyphs[order[info.codepoint]].draw(TransformPen(pen, (1, 0, 0, -1, x + pos.x_offset, -pos.y_offset)))
        x += pos.x_advance + tracking * upm
    return pen.getCommands(), x - tracking * upm, cap


def ink_extent(text='All My Days'):
    """(top, bottom) of the wordmark ink in font units, y down, baseline at 0."""
    inst = TTFont(FONT)
    glyphs, cmap = inst.getGlyphSet(), inst.getBestCmap()
    tops, bottoms = [], []
    for ch in set(text) - {' '}:
        pen = BoundsPen(glyphs)
        glyphs[cmap[ord(ch)]].draw(pen)
        bottoms.append(-pen.bounds[1]); tops.append(-pen.bounds[3])
    return min(tops), max(bottoms)


def lockup(dark=False, stacked=False, gap_ratio=0.32, cap_ratio=0.38):
    """Horizontal: cap height cap_ratio and gap gap_ratio of the mark height (owner, 2026-10-14: one type
    step below the first 46% / 26%, with a wider gap)."""
    d, w, cap = wordmark()
    ink = PAPER if dark else INK
    H = BOX[3]
    if stacked:
        ch = 0.28 * H; s = ch / cap; ww = w * s
        width = max(mark_width(H), ww); gap = 0.22 * H
        mx = (width - mark_width(H)) / 2
        word = f'<path fill="{ink}" transform="translate({(width - ww) / 2:.2f} {H + gap + ch:.2f}) scale({s:.5f})" d="{d}"/>'
        return width, H + gap + ch * 1.32, place(colour_body(), mx, 0, H) + word
    ch = cap_ratio * H; s = ch / cap; gap = gap_ratio * H
    x0 = mark_width(H) + gap
    base = H / 2 + ch / 2  # cap-height centre on the mark's centre
    word = f'<path fill="{ink}" transform="translate({x0:.2f} {base:.2f}) scale({s:.5f})" d="{d}"/>'
    return x0 + w * s, H, place(colour_body(), 0, 0, H) + word


TAGLINE = 'Keep your days. See your story.'  # owner, 2026-10-14


def composition(W, H, stops, lockup_h, tagline=TAGLINE):
    """Marketing canvas: pale sky gradient, horizontal lockup and the outlined tagline, centred."""
    lw, lh, body = lockup()
    s = lockup_h / lh
    d, tw, cap = wordmark(tagline)
    tcap = lockup_h * 0.16; ts = tcap / cap; gap = lockup_h * 0.42
    total = lockup_h + gap + tcap
    y0 = (H - total) / 2
    grad = ''.join(f'<stop offset="{o}" stop-color="{c}"/>' for o, c in stops)
    return (f'<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">{grad}</linearGradient></defs>'
            f'<rect width="{W}" height="{H}" fill="url(#bg)"/>'
            f'<g transform="translate({(W - lw * s) / 2:.2f} {y0:.2f}) scale({s:.5f})">{body}</g>'
            f'<path fill="{INK}" transform="translate({(W - tw * ts) / 2:.2f} {y0 + lockup_h + gap + tcap:.2f}) scale({ts:.5f})" d="{d}"/>')


# Launch splash (owner, 2026-10-14): the system splash cannot show text or motion, so it previews the in-app
# AuthSplash instead: its 96px tile at the centre of the screen, on AuthSplash's gradient colour at that point
# (the centre of any box sits halfway along a linear gradient: blue-950 → blue-700 at 50/54, oklab). AuthSplash
# keeps the tile there without animating it, and the name, tagline and loading dots appear below.
SPLASH_BG = '#1445DA'
# Mark height in every square/squircle tile (owner, 2026-10-15: bigger, less edge padding than 60%/72%).
TILE_MARK = 0.76
ADAPTIVE_MARK = 0.52  # Android adaptive icon, of the 108dp canvas: about the iOS proportion of the visible 72dp
SPLASH_TILE, SPLASH_RADIUS, SPLASH_MARK = 96, 25.6, TILE_MARK  # = AuthSplash size-[6rem], rounded-[1.6rem], mark 76%


def rounded_square(size, side, r):
    """Path d of a side-long rounded square centred on a size canvas (also valid Android pathData)."""
    a, b = (size - side) / 2, (size + side) / 2
    arc = f'A{r:g} {r:g} 0 0 1'
    return (f'M{a + r:g} {a:g} H{b - r:g} {arc} {b:g} {a + r:g} V{b - r:g} {arc} {b - r:g} {b:g} '
            f'H{a + r:g} {arc} {a:g} {b - r:g} V{a + r:g} {arc} {a + r:g} {a:g}Z')


def splash_body():
    defs, fill = sky_fill()
    return (f'{defs}<path fill="{fill}" d="{rounded_square(288, SPLASH_TILE, SPLASH_RADIUS)}"/>'
            + place(colour_body(), *optical_centred(288, SPLASH_MARK * SPLASH_TILE / 288)))


def write(name, body, vb, title, size=None):
    w, h = vb[2], vb[3]
    attrs = f'width="{size}" height="{size}"' if size else f'width="{w:.0f}" height="{h:.0f}"'
    (OUT / f'{name}.svg').write_text(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{" ".join(f"{v:g}" for v in vb)}" {attrs}><title>{title}</title>{body}</svg>\n')


def tile(bg, body, size=1024, mark_h=TILE_MARK, centre=optical_centred):
    at = centre(size, mark_h)
    if bg == 'sky':
        defs, fill = sky_fill()
        ground = f'{defs}<rect width="{size}" height="{size}" fill="{fill}"/>'
    else:
        ground = f'<rect width="{size}" height="{size}" fill="{bg}"/>' if bg else ''
    return ground + place(body, *at)


def main():
    OUT.mkdir(exist_ok=True)
    vb = (BOX[0], BOX[1], BOX[2], BOX[3])
    write('mark', colour_body(), vb, 'All My Days mark')
    write('mark-mono', mono_body(fill='#000'), vb, 'All My Days mark, one colour')
    write('mark-small', colour_body(SMALL), vb, 'All My Days mark, small-size cut')
    write('mark-small-mono', mono_body(SMALL, '#000'), vb, 'All My Days mark, small-size cut, one colour')
    d, w, cap = wordmark()
    top, bottom = ink_extent()
    # Baseline at y=0; the box is the ink extent (the l ascender and y descender), so nothing clips.
    write('wordmark', f'<path fill="{INK}" d="{d}"/>', (0, top, w, bottom - top), 'All My Days wordmark')
    for stacked in (False, True):
        for dark in (False, True):
            lw, lh, body = lockup(dark, stacked)
            name = f'lockup-{"stacked" if stacked else "horizontal"}{"-dark" if dark else ""}'
            write(name, body, (0, 0, lw, lh), f'All My Days lockup')
    write('icon-ios', tile('sky', colour_body()), (0, 0, 1024, 1024), 'iOS app icon', 1024)
    write('icon-ios-dark', tile(NIGHT, colour_body()), (0, 0, 1024, 1024), 'iOS app icon, dark', 1024)
    write('icon-ios-tinted', tile('#000', mono_body(fill='#fff')), (0, 0, 1024, 1024), 'iOS app icon, tinted (greyscale source)', 1024)
    # Adaptive icon: 108dp canvas; the mark's enclosing circle (62dp) stays inside the 66dp safe circle.
    write('android-foreground', tile(None, colour_body(), 108, ADAPTIVE_MARK, circle_centred), (0, 0, 108, 108), 'Android adaptive foreground', 432)
    write('android-monochrome', tile(None, mono_body(fill='#000'), 108, ADAPTIVE_MARK, circle_centred), (0, 0, 108, 108), 'Android adaptive monochrome', 432)
    write('notification', tile(None, mono_body(SMALL, '#fff'), 24, 0.84, centred), (0, 0, 24, 24), 'Android notification icon', 96)
    write('splash', splash_body(), (0, 0, 288, 288), 'Splash icon', 288)
    # Email-proportioned lockups (gap 42%, cap 46%) for exports; the sent emails use the mark image plus
    # live text instead (server/utils/email/templates.ts), because Gmail recolours text but not images.
    for dark in (False, True):
        lw, lh, body = lockup(dark, gap_ratio=0.42, cap_ratio=0.46)
        write(f'email-header{"-dark" if dark else ""}', body, (0, 0, lw, lh), 'All My Days')
    write('store-icon', tile('sky', colour_body(), 512), (0, 0, 512, 512), 'Store icon', 512)
    write('og-image', composition(1200, 630, ((0, '#F3F7FF'), (1, '#E6EFFF')), 150), (0, 0, 1200, 630), 'All My Days', None)
    write('play-feature', composition(1024, 500, ((0, '#EEF4FF'), (1, '#E3F4F6')), 128), (0, 0, 1024, 500), 'All My Days', None)
    (OUT / 'web').mkdir(exist_ok=True)
    for name, body, h in (('favicon-16', colour_body(SMALL), 1.0), ('favicon-32', colour_body(SMALL), 0.97),
                          ('favicon-48', colour_body(), 0.94), ('icon', colour_body(), 0.88)):
        write(f'web/{name}', tile(None, body, 256, h, centred), (0, 0, 256, 256), 'All My Days', 256)
    write('web/apple-touch-icon', tile('sky', colour_body(), 180), (0, 0, 180, 180), 'All My Days', 180)
    print('wrote', ', '.join(sorted(str(p.relative_to(OUT)) for p in OUT.rglob('*.svg'))))


if __name__ == '__main__':
    main()
