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

BRAND = {'sky': '#155DFC', 'page': '#66BCCB', 'sun': '#FFC247', 'ink': '#0F172B'}  # matches gen_kit.py


def rows():
    """(background, rgb, {check: ratio}) for every app background."""
    out = []
    for name, bg in backgrounds().items():
        mode = name.split('/')[0]
        r = {k: cr(col(v), bg) for k, v in BRAND.items()}
        r['wordmark'] = cr(col(BRAND['ink']), bg) if mode == 'light' else cr(WHITE, bg)
        r['primary text'] = cr(col('blue-600' if mode == 'light' else 'blue-400'), bg)
        # Today and the other inactive tabs share --mobile-tab-inactive (slate-400 / white 32%)
        r['inactive tab'] = cr(col('slate-400') if mode == 'light' else mix(WHITE, bg, .32), bg)
        out.append((name, bg, r))
    return out


if __name__ == '__main__':
    data = rows()
    keys = list(data[0][2])
    print(f'{"background":24}' + ''.join(f'{k:>14}' for k in keys))
    for name, _, r in data:
        print(f'{name:24}' + ''.join(f'{r[k]:14.2f}' for k in keys))
    print('sun on sky:', round(cr(col(BRAND['sun']), col(BRAND['sky'])), 2), ' page on sky:', round(cr(col(BRAND['page']), col(BRAND['sky'])), 2))
