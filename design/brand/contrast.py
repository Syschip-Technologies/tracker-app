#!/usr/bin/env python3
"""T0043 contrast check: brand mark colours and the app's primary shades against every
app background (each neutral palette, light and dark). Values mirror app/assets/css/main.css.
Usage: python3 design/brand/contrast.py [--md]
"""
import math, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
TW = dict(re.findall(r'--color-([a-z]+-\d+): (oklch\([^)]*\))', (ROOT / 'node_modules/tailwindcss/theme.css').read_text()))

def oklch(s):
    l, c, h = (float(v.rstrip('%')) for v in s[6:-1].split())
    l = l / 100 if l > 1 else l
    a, b = c * math.cos(math.radians(h)), c * math.sin(math.radians(h))
    l_, m_, s_ = (l + .3963377774 * a + .2158037573 * b) ** 3, (l - .1055613458 * a - .0638541728 * b) ** 3, (l - .0894841775 * a - 1.2914855480 * b) ** 3
    lin = (4.0767416621 * l_ - 3.3077115913 * m_ + .2309699292 * s_, -1.2684380046 * l_ + 2.6097574011 * m_ - .3413193965 * s_, -.0041960863 * l_ - .7034186147 * m_ + 1.7076147010 * s_)
    return tuple(min(1, max(0, x)) for x in lin)  # linear sRGB

def hexlin(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c)

def col(v):
    return hexlin(v) if v.startswith('#') else oklch(TW[v])

def enc(x): return x * 12.92 if x <= .0031308 else 1.055 * x ** (1 / 2.4) - .055
def dec(x): return x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4

def mix(a, b, t):  # color-mix(in srgb, a t, b): mixes gamma-encoded values
    return tuple(dec(enc(x) * t + enc(y) * (1 - t)) for x, y in zip(a, b))

def lum(c): return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]
def cr(a, b):
    x, y = sorted((lum(a), lum(b))); return (y + .05) / (x + .05)

WHITE, BLACK = (1, 1, 1), (0, 0, 0)
PALETTES = ['slate', 'gray', 'zinc', 'neutral', 'stone']

def backgrounds():
    out = {}
    for p in PALETTES:
        lp = 'slate' if p == 'neutral' else p  # light 'neutral' resolves to slate (themePreferences)
        out[f'light/{p}/page'] = mix(col(f'{lp}-100'), WHITE, .78)
        out[f'light/{p}/card'] = WHITE
        out[f'light/{p}/elevated'] = mix(WHITE, col(f'{lp}-100'), .36)
        out[f'dark/{p}/page'] = mix(col(f'{p}-900'), BLACK, .82)
        out[f'dark/{p}/bg'] = col(f'{p}-900')
        out[f'dark/{p}/card'] = col(f'{p}-800')
    return out

BRAND = {'sky': '#2563EB', 'page': '#8DAEFF', 'sun': '#FFC247'}
if __name__ == '__main__':
    bgs = backgrounds()
    rows = []
    for name, bg in bgs.items():
        mode, card = name.split('/')[0], bgs[name.rsplit('/', 1)[0] + '/card']
        prim = col('blue-600' if mode == 'light' else 'blue-400')
        tint = mix(col('blue-600'), card, .14) if mode == 'light' else mix(col('blue-400'), card, .30)
        rows.append((name, cr(col(BRAND['sky']), bg), cr(col(BRAND['page']), bg), cr(col(BRAND['sun']), bg), cr(prim, bg), cr(tint, card) if name.endswith('card') else None))
    print(f'{"background":24} sky   page  sun   primary-text  today-inactive(vs card)')
    for r in rows:
        print(f'{r[0]:24} {r[1]:4.2f}  {r[2]:4.2f}  {r[3]:4.2f}  {r[4]:4.2f}' + (f'          {r[5]:4.2f}' if r[5] else ''))
    print('white on bg-primary (light 600 / dark 400):', round(cr(WHITE, col('blue-600')), 2), round(cr(WHITE, col('blue-400')), 2))
    print('sun on sky:', round(cr(col(BRAND['sun']), col(BRAND['sky'])), 2), ' page on sky:', round(cr(col(BRAND['page']), col(BRAND['sky'])), 2))
