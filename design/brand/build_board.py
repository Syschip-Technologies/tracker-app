#!/usr/bin/env python3
"""T0043 logo concept board: each concept at true sizes and in the app's real contexts.

Usage: python3 design/brand/build_board.py [out.html]   (default: _ops/artifacts/t0043/board.html)
Concept SVGs live in design/brand/concepts/ and use fill="#111"; an optional second
path is the accent ("key") shape. Context colours mirror app/assets/css/main.css tokens.
"""
import json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CONCEPTS = ROOT / 'design/brand/concepts'
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / '_ops/artifacts/t0043/board.html'

# crop: tight viewBox for glyph contexts. tab: how the Today glyph meets the bar's top border:
#   line   the border runs through a horizontal gap in the mark at viewBox y = anchor
#   cut    the border stops short either side of the mark; anchor = viewBox y on the border
#   inside the mark sits within the bar (top = px below the border)
ITEMS = [
    dict(file='n-current-recolour-v2.svg', label='E · Current', crop='50 22 156 212', color=True,
         tab=dict(mode='cut', anchor=67.4, h=42),
         idea='Your current arch, sun and hills as a clean vector: app-blue sky, amber sun (today), two blue-family hills, and gaps of one constant width.',
         fit=['Keeps all the equity of the mark you like; the amber sun gives "today" its own colour.',
              'Two hill tones: the hills overlap, so contrast is what gives them depth.'],
         risk='Navy hill sinks on dark backgrounds; reads closest to a generic image icon; asymmetric.'),
    dict(file='o-journal-window-v6.svg', label='F · Journal window', crop='50 22 156 212', color=True,
         tab=dict(mode='cut', anchor=67.4, h=42),
         idea='The same arch made symmetric: the hills become the open pages of a journal, both in light periwinkle, and the sun sits at the centre of the sky.',
         fit=['Two readings in one simple shape: a window onto the day, and a journal opening onto it.',
              'An evolution of the current mark rather than a change.'],
         risk='Light pages against the blue sky are lower contrast than a dark page would be; the book reading is subtle at 16px.'),
    dict(file='n-current-aqua-v1.svg', label='E4 · Current, aqua hill', crop='50 22 156 212', color=True,
         tab=dict(mode='cut', anchor=67.4, h=42),
         idea='E with the near hill in a light aqua at the same brightness as the periwinkle far hill.',
         fit=['Both hills are light, so they read against the blue sky and on dark backgrounds; aqua and periwinkle separate them by hue.',
              'Fresher and lighter than the navy original, while staying in the cool blue family.'],
         risk='With equal brightness the hills separate by hue only, which is weaker in greyscale; the constant-width gap still divides them.'),    dict(file='n-current-dusk-v1.svg', label='E2 · Current, Dusk palette', crop='50 22 156 212', color=True, primary=('#6D5DFC', '#9A90FF'),
         tab=dict(mode='cut', anchor=67.4, h=42),
         idea='E in the Dusk palette: violet evening sky, amber sun, raspberry and tangerine hills.',
         fit=['The end of the day, when you write it down: warm, personal and unlike the blue of most productivity apps.',
              'Every colour sits at mid brightness, so the full-colour mark holds on white and on dark without a reversed version.'],
         risk='A bigger departure from the current blue; the app primary would move to violet.'),
    dict(file='o-journal-window-dusk-v1.svg', label='F2 · Journal window, Dusk palette', crop='50 22 156 212', color=True, rec=True, primary=('#6D5DFC', '#9A90FF'),
         tab=dict(mode='cut', anchor=67.4, h=42),
         idea='F in the Dusk palette, with both pages in one raspberry tone.',
         fit=['One tone for both pages: the gap already separates them, so a single colour strengthens the symmetry and the open-journal reading.',
              'Three colours, all mid brightness: simple, memorable, and works on light and dark.'],
         risk='A bigger departure from the current blue; the app primary would move to violet.'),
    dict(file='n-current-evergreen-v1.svg', label='E3 · Current, Evergreen palette', crop='50 22 156 212', color=True, primary=('#0E8466', '#3FC59A'),
         tab=dict(mode='cut', anchor=67.4, h=42),
         idea='E in the Evergreen palette: one green in three tones, with an ember sun as the only warm colour.',
         fit=['A different philosophy from Dusk: restraint instead of a spectrum. Everything is quiet except today, which is the one thing that glows.',
              'Evergreen means enduring, a growing archive that stays alive; green is also rare among journaling and habit apps.'],
         risk='Green leans toward health, finance and outdoors; the ember sun and the arch keep it personal.'),
    dict(file='o-journal-window-evergreen-v1.svg', label='F3 · Journal window, Evergreen palette', crop='50 22 156 212', color=True, primary=('#0E8466', '#3FC59A'),
         tab=dict(mode='cut', anchor=67.4, h=42),
         idea='F in the Evergreen palette: deep green sky, both pages in a lighter, sunlit green, and an ember sun.',
         fit=['Tonal and calm, with a single accent: the most restrained of the three palettes and the easiest to build a UI around.',
              'Pages one tone lighter than the sky, as if lit by the sun; all colours stay readable on light and dark.'],
         risk='Green leans toward health, finance and outdoors; the ember sun and the arch keep it personal.'),
]

LUCIDE = json.loads(next(ROOT.glob('node_modules/.pnpm/@iconify-json+lucide@*/node_modules/@iconify-json/lucide/icons.json')).read_text())
def lucide(name):
    return f'<svg viewBox="0 0 24 24" width="20" height="20">{LUCIDE["icons"][name]["body"]}</svg>'

def mark(file, crop=None, cls='mk', color=False):
    s = (CONCEPTS / file).read_text()
    paths = re.findall(r'<(?:path|circle|rect)[^>]*/>', s)
    multi = len(set(re.findall(r'fill="(#[0-9A-Fa-f]{3,6})"', s))) > 1
    out = []
    for i, p in enumerate(paths):
        if not color:
            p = re.sub(r'fill="#[0-9A-Fa-f]{3,6}"', 'fill="currentColor"', p).replace('stroke="#111"', 'stroke="currentColor"')
            if i == 1: p = p.replace('<path', '<path class="key cut"' if multi else '<path class="key"')
        out.append(p)
    vb = crop or '0 0 256 256'
    return f'<svg class="{cls}" viewBox="{vb}" aria-hidden="true">{"".join(out)}</svg>'

def glyph_geometry(item):
    _, cy, cw, ch = (float(v) for v in item['crop'].split())
    t = item['tab']; h = t['h']; w = cw * h / ch
    top = t['top'] if t['mode'] == 'inside' else -(t['anchor'] - cy) * h / ch
    return top, w, h

def prim(item):
    p = item.get('primary')
    return f'--p:{p[0]};--p-dark:{p[1]};' if p else ''

def tabbar(item, dark, active):
    tabs = [('book-marked', 'Journal'), ('circle-check-big', 'Habits'), None, ('milestone', 'My Story'), ('settings-2', 'Settings')]
    top, w, h = glyph_geometry(item)
    cells = []
    for t in tabs:
        if t is None:
            cells.append(f'<div class="tab today {"on" if active else ""}"><span class="tg" style="top:{top:.1f}px;height:{h}px">{mark(item["file"], item["crop"], "glyph")}</span><span class="lbl">Today</span></div>')
        else:
            on = (not active and t[1] == 'Journal')
            cells.append(f'<div class="tab {"on" if on else ""}">{lucide(t[0])}<span class="lbl">{t[1]}</span></div>')
    gap = f'--gap:{w / 2 + 6:.1f}px' if item['tab']['mode'] == 'cut' else '--gap:0px'
    return f'<div class="phone {"dark" if dark else ""}" style="{prim(item)}"><div class="tabbar" style="{gap}"><i class="bl"></i>{"".join(cells)}<i class="ind"></i></div></div>'

def concept_block(item):
    f, c, col = item['file'], item['crop'], item.get('color', False)
    sizes = ''.join(f'<div class="sz"><div style="width:{s}px;height:{s}px">{mark(f, color=col)}</div><small>{s}</small></div>' for s in (96, 64, 32, 24, 16))
    fav = f'<div class="browser"><div class="btab"><span class="fav">{mark(f, color=col)}</span>All My Days</div><div class="btab dim"><span class="fav blank"></span>Inbox</div></div>'
    header = f'<div class="webhead"><span class="hm">{mark(f, c, color=col)}</span><span class="wm">All My Days</span><span class="nav">Today · Journal · Habits · Story</span></div>'
    first_icon = f'<div class="ico ios white">{mark(f, c, color=True)}</div>' if col else f'<div class="ico ios">{mark(f, c)}</div>'
    icons = (f'<div class="icons">{first_icon}<div class="ico ios ink">{mark(f, c)}</div>'
             f'<div class="ico droid">{mark(f, c, color=col)}</div><div class="ico themed">{mark(f, c)}</div>'
             f'<div class="note"><span class="ng">{mark(f, c)}</span><b>All My Days</b> · Time for your evening check-in</div></div>')
    splash = f'<div class="splash"><span class="sm">{mark(f, c, color=col)}</span><span class="wm big">All My Days</span></div>'
    why = ''.join(f'<li>{w}</li>' for w in item['fit'])
    badge = '<span class="rec">Recommended</span>' if item.get('rec') else ''
    return f'''<section class="concept" style="{prim(item)}">
  <header><h2>{item["label"]}{badge}</h2><p class="idea">{item["idea"]}</p></header>
  <div class="hero"><div class="h light">{mark(f, color=col)}</div><div class="h darkbg">{mark(f, color=col)}</div><div class="h accent">{mark(f)}</div></div>
  <div class="sizes">{sizes}</div>
  <h3>Today button · light (inactive, active) · dark (inactive, active)</h3>
  <div class="tabs">{tabbar(item, False, False)}{tabbar(item, False, True)}{tabbar(item, True, False)}{tabbar(item, True, True)}</div>
  <h3>Web header, favicon, auth splash</h3>
  <div class="row">{header}{fav}</div>
  <div class="row">{splash}</div>
  <h3>App icons (iOS current blue, iOS ink/amber, Android adaptive, Android themed) and notification</h3>
  {icons}
  <div class="why"><ul>{why}</ul><p class="risk"><b>Risk:</b> {item["risk"]}</p></div>
</section>'''

compare = ''.join(f'<div class="cmp"><div class="tabs">{tabbar(i, False, True)}</div><small>{i["label"]}</small></div>' for i in ITEMS)

HTML = f'''<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Logo Concepts</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Outfit:wght@500;600;700&family=Source+Sans+3:wght@400;600&display=swap" rel="stylesheet">
<style>
:root {{ --p: oklch(54.6% 0.245 262.881); --p-dark: oklch(70.7% 0.165 254.624); --ink: #1d2b4f; --amber: #f2a33a;
  --slate400: oklch(70.4% 0.04 256.788); --n800: #262626; --page: #f6f7f9; --text: #172033; --muted: #5b6475; }}
* {{ box-sizing: border-box; }}
body {{ margin: 0; background: var(--page); color: var(--text); font: 15px/1.5 "Source Sans 3", system-ui, sans-serif; }}
main {{ max-width: 1120px; margin: 0 auto; padding: 40px 24px 80px; }}
h1, h2, .wm {{ font-family: Outfit, system-ui, sans-serif; }}
h1 {{ font-size: 30px; margin: 0 0 4px; letter-spacing: -0.01em; }}
.lead {{ color: var(--muted); margin: 0 0 28px; max-width: 760px; }}
h2 {{ font-size: 22px; margin: 0; display: flex; gap: 12px; align-items: center; }}
h3 {{ font: 600 11px/1 "Source Sans 3", sans-serif; letter-spacing: .12em; text-transform: uppercase; color: var(--muted); margin: 26px 0 10px; }}
.rec {{ font: 600 11px/1 "Source Sans 3"; letter-spacing: .08em; text-transform: uppercase; background: #fff4df; color: #8a5300; padding: 5px 8px; border-radius: 999px; }}
.idea {{ margin: 6px 0 0; font-size: 17px; }}
.concept {{ background: #fff; border: 1px solid #e6e8ee; border-radius: 16px; padding: 28px; margin: 0 0 28px; }}
.mk {{ display: block; width: 100%; height: 100%; }}
.key {{ fill: var(--key, currentColor); }}
.cut {{ fill: var(--cut, transparent); }}
.accent, .ios.ink {{ --cut: var(--amber); }}
.today .cut, .themed .cut, .note .cut {{ fill: currentColor; stroke: var(--ring); stroke-width: 11; paint-order: stroke; }}
.today {{ --ring: var(--card); }} .themed {{ --ring: #dce4f2; }} .note {{ --ring: #1f2329; }}
.ios.white {{ background: #fff; }}
.hero {{ display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; margin-top: 20px; }}
.h {{ aspect-ratio: 1.3; border-radius: 12px; display: grid; place-items: center; padding: 34px; }}
.h .mk {{ width: auto; height: 100%; }}
.light {{ background: #fff; border: 1px solid #eceef2; color: #111; }}
.darkbg {{ background: #14161b; color: #fff; }}
.accent {{ background: var(--ink); color: #fff; --key: var(--amber); }}
.sizes {{ display: flex; align-items: flex-end; gap: 22px; margin-top: 18px; color: #111; }}
.sz {{ display: grid; justify-items: center; gap: 6px; }} .sz small {{ color: var(--muted); font-size: 11px; }}
.tabs {{ display: flex; flex-wrap: wrap; gap: 14px; }}
.phone {{ background: #eef1f5; padding-top: 30px; border-radius: 14px; overflow: hidden; width: 390px; --line: #d3d9e2; --card: #fff; --pp: var(--p); }}
.phone.dark {{ background: #161616; --line: rgb(255 255 255 / .12); --card: var(--n800); --pp: var(--p-dark); }}
.tabbar {{ position: relative; height: 76px; padding-bottom: 14px; background: var(--card); display: grid; grid-template-columns: repeat(5, 1fr); color: var(--slate400); }}
.phone.dark .tabbar {{ color: rgb(255 255 255 / .32); }}
.bl {{ position: absolute; inset: 0 0 auto 0; height: 1px; background: linear-gradient(90deg, var(--line) calc(50% - var(--gap)), transparent calc(50% - var(--gap)), transparent calc(50% + var(--gap)), var(--line) calc(50% + var(--gap))); }}
.tab {{ position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px; }}
.tab.on {{ color: var(--pp); }}
.lbl {{ font-size: 9.5px; font-weight: 500; line-height: 1; }} .tab.on .lbl, .today .lbl {{ font-weight: 600; }}
.today .tg {{ position: absolute; left: 50%; transform: translateX(-50%); display: block; color: color-mix(in srgb, var(--pp) 14%, var(--card)); }}
.phone.dark .today .tg {{ color: color-mix(in srgb, var(--pp) 30%, var(--card)); }}
.today.on .tg {{ color: var(--pp); }}
.glyph {{ height: 100%; width: auto; display: block; overflow: visible; }}
.today .lbl {{ position: absolute; top: 43px; }}
.ind {{ position: absolute; left: 50%; bottom: 5px; width: 120px; height: 4px; border-radius: 9px; background: var(--line); transform: translateX(-50%); }}
.row {{ display: flex; flex-wrap: wrap; gap: 14px; margin-bottom: 14px; }}
.webhead {{ flex: 1 1 520px; display: flex; align-items: center; gap: 10px; background: #fff; border: 1px solid #e6e8ee; border-radius: 12px; padding: 14px 18px; color: var(--p); }}
.hm {{ height: 26px; display: block; }} .hm svg {{ height: 26px; width: auto; display: block; }}
.wm {{ font-weight: 600; font-size: 19px; letter-spacing: -0.01em; color: var(--text); }}
.nav {{ margin-left: auto; color: var(--muted); font-size: 14px; }}
.browser {{ display: flex; gap: 2px; background: #dfe3ea; border-radius: 10px 10px 0 0; padding: 8px 8px 0; align-self: flex-start; }}
.btab {{ display: flex; align-items: center; gap: 8px; background: #fff; border-radius: 8px 8px 0 0; padding: 8px 14px; font-size: 13px; color: #222; }}
.btab.dim {{ background: transparent; color: #666; }}
.fav {{ width: 16px; height: 16px; color: var(--p); display: block; }} .fav.blank {{ background: #b9c0cc; border-radius: 3px; }}
.splash {{ flex: 1; display: flex; flex-direction: column; align-items: center; gap: 14px; padding: 34px; border-radius: 12px; background: linear-gradient(180deg, #f3f6fc, #fff); border: 1px solid #e6e8ee; color: var(--p); }}
.sm svg {{ height: 72px; width: auto; display: block; }} .wm.big {{ font-size: 28px; font-weight: 700; }}
.icons {{ display: flex; flex-wrap: wrap; align-items: center; gap: 18px; padding: 18px; border-radius: 12px; background: linear-gradient(135deg, #c9d6ea, #e9d8c8); }}
.ico {{ width: 76px; height: 76px; display: grid; place-items: center; padding: 18px; }}
.ios {{ border-radius: 18px; background: var(--p); color: #fff; }}
.ios.ink {{ background: var(--ink); --key: var(--amber); }}
.droid {{ border-radius: 50%; background: #fff; color: var(--p); padding: 21px; }}
.themed {{ border-radius: 50%; background: #dce4f2; color: #34476b; padding: 21px; }}
.note {{ display: flex; align-items: center; gap: 8px; background: #1f2329; color: #e9edf3; font-size: 13px; padding: 10px 14px; border-radius: 14px; }}
.ng svg {{ height: 16px; width: auto; display: block; color: #fff; }}
.why {{ margin-top: 20px; color: var(--muted); }} .why ul {{ margin: 0 0 6px; padding-left: 18px; }} .risk {{ margin: 0; }}
.compare {{ display: flex; flex-wrap: wrap; gap: 16px; margin: 0 0 32px; }} .cmp {{ display: grid; gap: 6px; justify-items: center; }} .cmp small {{ color: var(--muted); }}
</style></head><body><main>
<h1>All My Days · logo concepts</h1>
<p class="lead">The current logo redrawn (E) and its symmetric evolution (F), each in the calm palette and two bold palettes with different philosophies: Dusk (E2, F2), a warm spectrum, and Evergreen (E3, F3), one hue with today as the only accent. All gaps are one constant width. Bold concepts show the app primary moved to their sky colour. The Today glyph is designed with the bar&rsquo;s top line; the third hero shows an ink + amber one-colour version. The wordmark is Outfit for now (live text; it gets outlined for the final).</p>
<h3>Side by side · Today button active</h3>
<div class="compare">{compare}</div>
{"".join(concept_block(i) for i in ITEMS)}
</main></body></html>'''

OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text(HTML)
print(f'wrote {OUT}')
