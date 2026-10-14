#!/usr/bin/env python3
"""T0043 approval board for the chosen mark (F4): every version that needs a design decision,
shown at real size and in context. Everything else in the kit is derived from these.

Usage: python3 design/brand/build_approval.py [out.html]   (default: _ops/artifacts/t0043/approval.html)
Reads design/brand/final/ (run gen_kit.py first), the Today glyph from app/components/AppHomeMark.vue,
and contrast figures from contrast.py. Context colours mirror app/assets/css/main.css.
"""
import base64, json, re, sys
from pathlib import Path

import contrast

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
FINAL = HERE / 'final'
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / '_ops/artifacts/t0043/approval.html'
WEB = ROOT / '_ops/artifacts/t0043/web'  # rasters rendered from final/web (see gen_kit.py)
LUCIDE = json.loads(next(ROOT.glob('node_modules/.pnpm/@iconify-json+lucide@*/node_modules/@iconify-json/lucide/icons.json')).read_text())


def art(name, cls=''):
    s = (FINAL / f'{name}.svg').read_text()
    s = re.sub(r'<title>.*?</title>', '', s)
    return re.sub(r' width="[^"]*" height="[^"]*"', f' class="{cls}" aria-hidden="true"', s, count=1)


def png(path):
    return 'data:image/png;base64,' + base64.b64encode(Path(path).read_bytes()).decode()


def today_glyph():
    vue = (ROOT / 'app/components/AppHomeMark.vue').read_text()
    svg = re.search(r'<svg.*?</svg>', vue, re.S).group(0)
    return svg.replace('class="app-home-mark-cut"', 'class="cut"').replace('<svg ', '<svg class="tg" ', 1)


def lucide(name):
    return f'<svg viewBox="0 0 24 24" width="20" height="20">{LUCIDE["icons"][name]["body"]}</svg>'


def tabbar(dark, active):
    tabs = [('book-marked', 'Journal'), ('circle-check-big', 'Habits'), None, ('milestone', 'My Story'), ('settings-2', 'Settings')]
    cells = []
    for t in tabs:
        if t is None:
            cells.append(f'<div class="tab today {"on" if active else ""}">{today_glyph()}<span class="lbl">Today</span></div>')
        else:
            cells.append(f'<div class="tab {"on" if not active and t[1] == "Journal" else ""}">{lucide(t[0])}<span class="lbl">{t[1]}</span></div>')
    return f'<div class="phone {"dark" if dark else ""}"><div class="tabbar">{"".join(cells)}</div></div>'


def section(num, title, decide, body):
    return f'<section><h2><span>{num}</span>{title}</h2><p class="decide"><b>Approve:</b> {decide}</p>{body}</section>'


def contrast_table():
    keys = ['sky', 'page', 'sun', 'wordmark', 'primary text', 'inactive tab']
    head = ''.join(f'<th>{k}</th>' for k in keys)
    body = ''
    for name, _, r in contrast.rows():
        mode, pal, surf = name.split('/')
        if surf == 'elevated':
            continue
        cells = ''.join(f'<td class="{"lo" if r[k] < 3 else ""}">{r[k]:.1f}</td>' for k in keys)
        body += f'<tr><th>{mode} · {pal} · {surf}</th>{cells}</tr>'
    return f'<table class="ct"><tr><th></th>{head}</tr>{body}</table>'


# Wordmark candidates for the live switcher: (family, weights, default weight, note). Live text only;
# the chosen font gets outlined into the masters by gen_kit.py.
FONTS = [
    # Varela Round ships one weight; heavier steps are a same-colour stroke (w*:stroke em), which the
    # outlined master reproduces by offsetting the glyph outlines.
    ('Varela Round', ('400', '500*:0.012', '600*:0.024', '700*:0.036'), '500*:0.012', 'rounded, calm; * = synthetic weight'),
    ('M PLUS Rounded 1c', (500, 700, 800), 700, 'rounded, compact'),
    ('Zen Maru Gothic', (500, 700, 900), 700, 'my pick: rounded, refined'),
    ('Fredoka', (400, 500, 600), 500, 'rounded, friendlier, slightly playful'),
    ('Nunito', (600, 700, 800), 700, 'soft rounded ends'),
    ('Rubik', (400, 500, 600), 500, 'softened corners, less round'),
    ('Nunito Sans', (600, 700, 800), 700, 'round shapes, crisp ends'),
    ('Readex Pro', (400, 500, 600), 500, 'soft modern geometric'),
    ('Quicksand', (600, 700), 700, 'roundest'),
    ('Mulish', (600, 700, 800), 700, ''),
    ('Poppins', (500, 600), 500, ''),
    ('Lexend', (400, 500, 600), 500, ''),
    ('Figtree', (500, 600, 700), 600, 'previous pick'),
    ('Outfit', (500, 600, 700), 600, 'original'),
]
# Tagline candidates: (line, source). Astra's ranked three (2026-10-14), then Claude's.
TAGLINES = [
    ('Keep your days. See your story.', 'Astra #1'),
    ('Your whole life, coming into view.', 'Astra #2'),
    ('The everyday belongs in your story.', 'Astra #3'),
    ('Where your days add up.', 'Claude'),
    ('Today, kept. Your life, in view.', 'Claude'),
    ('One day at a time. All of them.', 'Claude'),
    ('Every day has a place.', 'Claude'),
    ('Turn your days into a story.', 'you'),
]
DESCRIPTOR = 'A daily journal and a timeline of your life.'


def lockup(h, kind='', dark=False):
    return (f'<span class="lockup {kind} {"dark" if dark else ""}" style="--h:{h}px">{art("mark", "m")}'
            f'<span class="wm">All My Days</span></span>')


def switcher():
    fonts = ''.join(f'<button type="button" data-font="{f}" data-weights="{",".join(map(str, w))}" data-default="{d}" title="{n}" style="font-family:\'{f}\'">'
                    f'{f}{"<em>" + n + "</em>" if n else ""}</button>' for f, w, d, n in FONTS)
    tags = ''.join(f'<button type="button" data-tagline="{i}"><span>{t}</span><em>{src}</em></button>' for i, (t, src) in enumerate(TAGLINES))
    return (f'<div class="switch"><div><b>Wordmark font</b><div class="chips fonts">{fonts}</div></div>'
            f'<div><b>Weight</b><div class="chips weights"></div><b>Spacing</b><input type="range" min="-30" max="30" step="5" value="0" class="track"><span class="tv"></span></div>'
            f'<div class="tags-row"><b>Tagline</b><div class="chips tags">{tags}<input class="custom" type="text" placeholder="Write your own…" aria-label="Custom tagline"></div></div></div>')


def build():
    sizes = ''.join(f'<div class="ms">{lockup(h)}<small>{h}px mark</small></div>' for h in (40, 28, 20, 16))
    s1 = section(1, 'Lockups: logo and name', 'Pick the wordmark font with the switcher at the top (live text here; your pick gets outlined into the masters). '
                 'Proportions are approved: horizontal name cap height 46% of the mark, gap 26%; stacked cap height 28%. Ink is slate-900 on light, white on dark. '
                 'Clear space on every side = the sun&rsquo;s diameter. Smallest horizontal lockup: 16px mark.',
                 f'<div class="row"><div class="tile w">{lockup(64)}</div><div class="tile p">{lockup(64)}</div><div class="tile d">{lockup(64, dark=True)}</div></div>'
                 f'<div class="row"><div class="tile w tall">{lockup(110, "stacked")}</div><div class="tile d tall">{lockup(110, "stacked", True)}</div>'
                 f'<div class="tile w clear"><div class="cs">{lockup(64)}</div><small>Clear space: one sun diameter</small></div></div>'
                 f'<div class="row sizes">{sizes}</div>')

    smalls = ''.join(f'<span style="height:{h}px">{art("mark-small-mono", "mk")}</span>' for h in (32, 24, 16))
    mono = (f'<div class="row"><div class="tile w sq">{art("mark-mono", "mk")}</div>'
            f'<div class="tile n sq">{art("mark-mono", "mk white")}</div>'
            f'<div class="tile w sq">{art("mark-mono", "mk blue")}</div>'
            f'<div class="tile p sq smalls">{smalls}</div></div>')
    tabs = f'<div class="tabs">{tabbar(False, False)}{tabbar(False, True)}{tabbar(True, False)}{tabbar(True, True)}</div>'
    notif = (f'<div class="row"><div class="status"><span class="time">9:41</span><span class="ni">{art("notification", "nf")}</span></div>'
             f'<div class="shade"><span class="nc">{art("notification", "nf")}</span><div><b>All My Days</b><br>Time for your evening check-in</div></div>'
             f'<div class="themed">{art("android-monochrome", "am")}</div></div>')
    s2 = section(2, 'One-colour versions', 'One solid shape with the gaps cut out and the sun as an empty hole, so the background shows through. '
                 'Small sizes keep the same hole proportion. Used for the Today tab, the Android notification icon (white), Android themed icons and iOS tinted icons. '
                 'Today tab: the top of the sun hole sits exactly on the underside of the bar&rsquo;s top border, so the hole lies fully inside the bar; '
                 'the line stops 6px either side of the mark; inactive uses the same grey as the other tabs.',
                 mono + '<h3>Today tab (exact app component and position) · light inactive, light active, dark inactive, dark active</h3>' + tabs +
                 '<h3>Android status bar, notification and themed icon</h3>' + notif)

    ios = ''.join(f'<figure><div class="ios {c}">{art(n, "ic")}</div><figcaption>{t}</figcaption></figure>'
                  for n, c, t in (('icon-ios', '', 'iOS'), ('icon-ios-dark', '', 'iOS dark'), ('icon-ios-tinted', 'tint', 'iOS tinted')))
    droid = ''.join(f'<figure><div class="ad {c}">{art("android-foreground", "ic")}</div><figcaption>{t}</figcaption></figure>'
                    for c, t in (('circle', 'Android circle'), ('squircle', 'Android squircle'), ('circle safe', '66dp safe zone')))
    home = ''.join(f'<div class="app"><div class="ai {c}">{x}</div><span>{n}</span></div>' for c, x, n in
                   (('g1', '', 'Calendar'), ('', art('icon-ios', 'ic'), 'All My Days'), ('g2', '', 'Photos'), ('g3', '', 'Notes')))
    splash = f'<div class="splash">{art("splash", "sp")}</div><div class="splash dk">{art("splash", "sp")}</div>'
    s3 = section(3, 'App icons and splash', 'Approved. White tile with the full-colour mark; iOS dark and tinted; Android adaptive inside the 66dp safe circle; splash on white or slate-900.',
                 f'<div class="row icons">{ios}{droid}</div><h3>Home screen and splash</h3><div class="row"><div class="home">{home}</div>{splash}</div>')

    zoom = ''.join(f'<figure><img class="px" src="{png(p)}" width="64" height="64"><figcaption>{t}</figcaption></figure>'
                   for p, t in ((WEB / 'r16.png', 'regular at 16px'), (WEB / 'f16.png', 'small cut at 16px'), (WEB / 'f32.png', 'small cut at 32px')) if p.exists())
    ladder = ''.join(f'<span style="height:{h}px">{art(n, "mk")}</span>' for n in ('mark', 'mark-small') for h in (32, 24, 16))
    tabs_b = ''.join(f'<div class="browser {m}"><div class="btab"><img src="{png(WEB / "f32.png")}" width="16" height="16">All My Days</div>'
                     f'<div class="btab dim"><span class="blank"></span>Inbox</div></div>' for m in ('', 'dk'))
    s4 = section(4, 'Small-size cut', 'Below 32px the mark switches to a cut with wider gaps (14 instead of 9) and the same sun proportion as the regular mark. '
                 'Used for the favicon (16, 32) and the notification icon; the regular mark from 48px up.',
                 f'<div class="row"><div class="tile w ladder">{ladder}<small>regular 32/24/16 · small cut 32/24/16</small></div>'
                 f'<div class="tile d ladder">{ladder}</div></div><div class="row">{zoom}</div><div class="row">{tabs_b}</div>')

    mail = ''.join(f'<div class="mail {m}"><div class="card"><div class="mh">{lockup(28, "roomy", bool(m))}</div><hr>'
                   f'<h4>Your sign-in code</h4><div class="code">482 913</div><p>Enter this code in the app, or use the button below.</p>'
                   f'<span class="btn">Confirm email</span></div></div>' for m in ('', 'dk'))
    s5 = section(5, 'Applied layouts', 'Social share image 1200&times;630 (half size), email header on a 520px card (light and dark mail clients) and the Google Play feature graphic 1024&times;500 (half size). '
                 'Pick the tagline with the switcher at the top (Astra&rsquo;s ranked three, then mine; the descriptor under it says what the app is). The email header uses a wider gap between mark and name (42%), because at 28px the standard gap looks cramped.',
                 f'<div class="row"><div class="og">{lockup(84)}<div class="copy"><p class="tl">{TAGLINES[0][0]}</p><p class="ds">{DESCRIPTOR}</p></div></div>'
                 f'<div class="play">{lockup(70)}<div class="copy"><p class="tl">{TAGLINES[0][0]}</p><p class="ds">{DESCRIPTOR}</p></div></div></div><div class="row">{mail}</div>')

    sw = ''.join(f'<div class="sw"><i style="background:{c}"></i><b>{n}</b><span>{c}<br>{r}</span></div>' for n, c, r in (
        ('Sky', '#155DFC', 'app primary (blue-600), so the logo and the active Today tab match'),
        ('Aqua pages', '#66BCCB', 'the journal pages'), ('Sun', '#FFC247', 'today'), ('Ink', '#0F172B', 'wordmark on light (slate-900)')))
    s6 = section(6, 'Colour and contrast', 'Approved. On light backgrounds the sky outlines the mark (4.9:1 or more); on dark ones the aqua pages do (6.7:1 or more). '
                 'Amber cells are under 3:1: the sun and pages on light sit inside the sky&rsquo;s outline; the inactive tab colour is the app&rsquo;s existing grey for every inactive tab, always paired with a text label.',
                 f'<div class="row">{sw}</div>{contrast_table()}')

    families = '&'.join('family=' + f.replace(' ', '+') + ':wght@' + ';'.join(sorted({str(x).split('*')[0].split(':')[0] for x in w}))
                        for f, w, _, _ in FONTS)
    head = ('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
            f'<title>Brand Approval</title><link href="https://fonts.googleapis.com/css2?family=Source+Sans+3:wght@400;600;700&{families}&display=swap" rel="stylesheet">'
            f'<style>{CSS}</style></head>')
    return (head + f'<body>{switcher()}<main><h1>All My Days · brand approval</h1>'
            '<p class="lead">F4, the journal window with aqua pages. Open decisions: the wordmark font and the tagline (switchers above), '
            'the one-colour hole, and the email header gap. Everything else is approved.</p>'
            f'{s1}{s2}{s3}{s4}{s5}{s6}</main><script>{JS}</script></body></html>')


JS = r"""
const root = document.documentElement, weights = document.querySelector('.weights'), track = document.querySelector('.track'), tv = document.querySelector('.tv');
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };
function setWeight(code) {
  const [w, stroke] = String(code).replace('*', '').split(':');
  root.style.setProperty('--wm-weight', w); root.style.setProperty('--wm-stroke', (stroke || 0) + 'em'); store.set('wm-weight', code);
  weights.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.w === String(code)));
}
function setFont(btn, keepWeight) {
  document.querySelectorAll('.fonts button').forEach(b => b.classList.toggle('on', b === btn));
  root.style.setProperty('--wm-font', `"${btn.dataset.font}"`); store.set('wm-font', btn.dataset.font);
  const ws = btn.dataset.weights.split(',');
  weights.innerHTML = ws.map(w => `<button type="button" data-w="${w}">${w.split(':')[0]}</button>`).join('');
  setWeight(keepWeight && ws.includes(keepWeight) ? keepWeight : btn.dataset.default);
}
function setTrack(v) { root.style.setProperty('--wm-track', (v / 1000) + 'em'); tv.textContent = (v / 1000).toFixed(3) + 'em'; store.set('wm-track', v); }
const custom = document.querySelector('.custom');
function showTagline(text) { document.querySelectorAll('.tl').forEach(p => { p.textContent = text; }); }
function setTagline(btn) {
  document.querySelectorAll('.tags button').forEach(b => b.classList.toggle('on', b === btn)); custom.classList.remove('on');
  showTagline(btn.querySelector('span').textContent); store.set('tagline', btn.dataset.tagline);
}
function setCustom(text) {
  document.querySelectorAll('.tags button').forEach(b => b.classList.remove('on')); custom.classList.add('on');
  showTagline(text); store.set('tagline', 'custom'); store.set('tagline-custom', text);
}
custom.addEventListener('input', () => setCustom(custom.value));
document.querySelector('.fonts').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setFont(b); });
weights.addEventListener('click', e => { const b = e.target.closest('button'); if (b) setWeight(b.dataset.w); });
document.querySelector('.tags').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setTagline(b); });
track.addEventListener('input', () => setTrack(+track.value));
const saved = [...document.querySelectorAll('.fonts button')].find(b => b.dataset.font === store.get('wm-font'));
setFont(saved || document.querySelector('.fonts button'), store.get('wm-weight'));
track.value = store.get('wm-track') ?? 0; setTrack(+track.value);
const tagBtns = document.querySelectorAll('.tags button');
if (store.get('tagline') === 'custom' && store.get('tagline-custom')) { custom.value = store.get('tagline-custom'); setCustom(custom.value); }
else setTagline(tagBtns[+store.get('tagline')] || tagBtns[0]);
"""


CSS = '''
:root { --wm-font: "Varela Round"; --wm-weight: 400; --wm-stroke: 0.012em; --wm-track: 0em; --sky: #155DFC; --ink: #0F172B; --page: #f6f7f9; --text: #172033; --muted: #5b6475; --line: #e6e8ee; --amber: #b45309; }
* { box-sizing: border-box; }
body { margin: 0; background: var(--page); color: var(--text); font: 15px/1.5 "Source Sans 3", system-ui, sans-serif; }
main { max-width: 1180px; margin: 0 auto; padding: 40px 16px 80px; }
h1 { font-size: 32px; margin: 0 0 6px; } .lead { color: var(--muted); max-width: 820px; margin: 0 0 28px; }
section { background: #fff; border: 1px solid var(--line); border-radius: 16px; padding: 24px; margin: 0 0 24px; }
h2 { margin: 0 0 6px; font-size: 22px; display: flex; gap: 10px; align-items: center; }
h2 span { display: grid; place-items: center; width: 28px; height: 28px; border-radius: 50%; background: var(--sky); color: #fff; font-size: 15px; }
h3 { font-size: 12px; letter-spacing: .1em; text-transform: uppercase; color: var(--muted); margin: 22px 0 10px; }
.decide { margin: 0 0 18px; color: var(--muted); max-width: 900px; } .decide b { color: var(--text); }
.row { display: flex; flex-wrap: wrap; gap: 14px; margin: 0 0 14px; align-items: flex-start; }
.tile { flex: 1 1 300px; min-height: 150px; border-radius: 12px; display: grid; place-items: center; padding: 28px; position: relative; }
.tile.w { background: #fff; border: 1px solid var(--line); } .tile.p { background: #f1f5f9; } .tile.d { background: #171717; } .tile.n { background: var(--ink); }
.tile.tall { min-height: 230px; } .tile.sq { flex: 0 0 170px; min-height: 170px; }
.lk { height: 64px; width: auto; max-width: 100%; } .tall .lk { height: 150px; }
.tile small, .ms small { position: absolute; bottom: 8px; left: 12px; font-size: 12px; color: var(--muted); }
.clear .cs { padding: 15px; outline: 1px dashed #93a4c3; } .clear .lk { height: 64px; display: block; }
.sizes { align-items: flex-end; } .ms { position: relative; padding: 10px 14px 26px; background: #fff; border: 1px solid var(--line); border-radius: 10px; }
.ms .fit { height: 100%; width: auto; display: block; }
.mk { height: 110px; width: auto; display: block; } .mk.white path { fill: #fff; } .mk.blue path { fill: var(--sky); }
.smalls { display: flex; gap: 18px; align-items: center; } .smalls span { display: block; } .smalls .mk, .ladder .mk { height: 100%; }
.tabs { display: grid; grid-template-columns: repeat(2, minmax(0, 390px)); gap: 14px; }
.phone { --card: #fff; --pg: #f8fafc; --bd: #dfe5ee; --in: oklch(70.4% 0.04 256.788); --on: var(--sky); background: var(--pg); padding-top: 34px; border-radius: 14px; overflow: hidden; border: 1px solid var(--line); }
.phone.dark { --card: #262626; --pg: #121212; --bd: rgb(255 255 255 / .12); --in: rgb(255 255 255 / .32); --on: oklch(70.7% 0.165 254.624); border-color: #333; }
.tabbar { position: relative; height: 72px; padding-bottom: 10px; background: var(--card); display: grid; grid-template-columns: repeat(5, 1fr);
  border-top: 1px solid transparent; background-origin: border-box;
  background-image: linear-gradient(to right, var(--bd) calc(50% - 21px), transparent 0 calc(50% + 21px), var(--bd) 0); background-size: 100% 1px; background-repeat: no-repeat; }
.tab { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px; color: var(--in); }
.tab svg { fill: none; stroke: currentColor; } .tab.on { color: var(--on); }
.lbl { font-size: 9.5px; font-weight: 500; line-height: 1; } .tab.on .lbl, .today .lbl { font-weight: 600; }
.today { justify-content: flex-start; --app-home-mark-cutout: var(--card); }
.today .tg { position: absolute; top: calc(-42px * 31 / 201.6); height: 42px; width: 30px; stroke: none; }  /* hole top on the border's underside, as in main.css */
.today .tg .cut { fill: none; stroke: var(--card); stroke-width: 9; stroke-linejoin: round; }
.today .lbl { position: absolute; top: calc(42px - 42px * 31 / 201.6 + 5px); }
.status { flex: 0 0 300px; height: 40px; background: #111; color: #fff; border-radius: 10px; display: flex; align-items: center; gap: 12px; padding: 0 14px; font-weight: 600; }
.status .nf, .nc .nf { height: 18px; width: 18px; display: block; }
.shade { flex: 1 1 360px; display: flex; gap: 12px; align-items: center; background: #eef1f6; border-radius: 16px; padding: 12px 14px; font-size: 14px; }
.nc { width: 34px; height: 34px; border-radius: 50%; background: var(--sky); display: grid; place-items: center; }
.themed { width: 96px; height: 96px; border-radius: 50%; background: #dbe4ff; display: grid; place-items: center; overflow: hidden; }
.themed .am { width: 96px; height: 96px; } .themed .am path { fill: #1d3b8f; }
.icons figure, .row > figure { margin: 0; text-align: center; font-size: 12px; color: var(--muted); }
.ios { width: 120px; height: 120px; border-radius: 27px; overflow: hidden; box-shadow: 0 1px 3px rgb(0 0 0 / .18); margin-bottom: 6px; }
.ios.tint path { fill: #f3c873; }  /* iOS applies the user's tint to the greyscale source */ .ios .ic { width: 100%; height: 100%; display: block; }
.ad { width: 120px; height: 120px; overflow: hidden; background: #fff; box-shadow: 0 1px 3px rgb(0 0 0 / .18); margin-bottom: 6px; position: relative; }
.ad .ic { width: 150%; height: 150%; margin: -25%; display: block; }  /* launchers show the inner 72 of 108dp */
.ad.circle { border-radius: 50%; } .ad.squircle { border-radius: 34%; }
.ad.safe::after { content: ""; position: absolute; inset: 19.44%; border: 1.5px dashed #e11d48; border-radius: 50%; }
.ad.safe { border-radius: 0; } .ad.safe .ic { width: 100%; height: 100%; margin: 0; }
.home { flex: 1 1 420px; display: flex; gap: 22px; padding: 26px; border-radius: 16px; background: linear-gradient(135deg, #7c8fb5, #c9a98f); }
.app { display: flex; flex-direction: column; align-items: center; gap: 6px; color: #fff; font-size: 12px; text-shadow: 0 1px 2px rgb(0 0 0 / .4); }
.ai { width: 64px; height: 64px; border-radius: 15px; overflow: hidden; background: #fff; } .ai .ic { width: 100%; height: 100%; display: block; }
.ai.g1 { background: #f2f2f2; } .ai.g2 { background: linear-gradient(135deg, #fbbf24, #ec4899); } .ai.g3 { background: #fde68a; }
.splash { width: 150px; height: 300px; border-radius: 22px; background: #fff; border: 1px solid var(--line); display: grid; place-items: center; }
.splash.dk { background: var(--ink); border-color: var(--ink); } .splash .sp { width: 110px; height: 110px; }
.ladder { display: flex; gap: 14px; align-items: center; justify-content: center; } .ladder span { display: block; }
.px { image-rendering: pixelated; border: 1px solid var(--line); background: #fff; }
.browser { flex: 1 1 360px; background: #dfe3ea; border-radius: 10px 10px 0 0; padding: 8px 8px 0; display: flex; gap: 4px; }
.browser.dk { background: #2a2b2f; } .btab { display: flex; align-items: center; gap: 8px; background: #fff; border-radius: 8px 8px 0 0; padding: 8px 14px; font-size: 13px; }
.browser.dk .btab { background: #3c3d42; color: #eee; } .btab.dim { background: transparent; color: #667; } .blank { width: 16px; height: 16px; border-radius: 3px; background: #b8bec8; }
.og { flex: 0 0 600px; height: 315px; border-radius: 10px; background: linear-gradient(180deg, #f3f7ff, #e6efff); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 18px; border: 1px solid var(--line); }
.copy { text-align: center; } .copy p { margin: 0; } .tl { color: var(--ink); font: 600 22px/1.25 var(--wm-font), sans-serif; } .ds { color: #475569; font-size: 15px; margin-top: 6px !important; }
.play { flex: 0 0 512px; height: 250px; border-radius: 10px; background: linear-gradient(135deg, #eef4ff, #e3f4f6); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; border: 1px solid var(--line); }
.play .lk { height: 70px; }
.mail { flex: 1 1 420px; background: #f1f5f9; padding: 24px; border-radius: 12px; } .mail.dk { background: #0b0b0c; }
.card { max-width: 520px; margin: 0 auto; background: #fff; border-radius: 12px; padding: 22px 26px; } .mail.dk .card { background: #1c1c1e; color: #f2f2f2; }
.mh .lk { height: 28px; } .card hr { border: 0; border-top: 1px solid #e5e7eb; margin: 16px 0; } .mail.dk hr { border-color: #333; }
.card h4 { margin: 0 0 8px; font-size: 18px; } .code { font: 700 30px/1.2 ui-monospace, monospace; letter-spacing: .14em; margin: 6px 0 10px; }
.card p { margin: 0 0 14px; color: #64748b; font-size: 14px; } .btn { display: inline-block; background: var(--sky); color: #fff; padding: 9px 16px; border-radius: 8px; font-weight: 600; font-size: 14px; }
.sw { flex: 1 1 240px; display: grid; grid-template-columns: 44px 1fr; gap: 2px 12px; font-size: 13px; color: var(--muted); }
.sw i { grid-row: span 2; width: 44px; height: 44px; border-radius: 10px; border: 1px solid var(--line); } .sw b { color: var(--text); font-size: 14px; }
.ct { border-collapse: collapse; font-size: 13px; width: 100%; } .ct th, .ct td { padding: 5px 8px; border-bottom: 1px solid var(--line); text-align: right; }
.ct tr > th:first-child { text-align: left; font-weight: 600; } .ct td.lo { color: var(--amber); }
.switch { position: sticky; top: 0; z-index: 5; background: rgb(255 255 255 / .96); backdrop-filter: blur(6px); border-bottom: 1px solid var(--line); padding: 10px 16px; display: flex; flex-wrap: wrap; gap: 8px 28px; align-items: flex-start; }
.switch b { font-size: 11px; letter-spacing: .1em; text-transform: uppercase; color: var(--muted); margin-right: 8px; }
.switch > div { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; } .tags-row { flex-basis: 100%; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; }
.chips button { font: 500 13px/1 "Source Sans 3", sans-serif; border: 1px solid var(--line); background: #fff; border-radius: 999px; padding: 7px 12px; cursor: pointer; color: var(--text); }
.chips button em { font-style: normal; color: var(--muted); margin-left: 6px; font-size: 12px; }
.chips button.on { background: var(--ink); border-color: var(--ink); color: #fff; } .chips button.on em { color: #cbd5e1; }
.custom { font: 13px/1 "Source Sans 3", sans-serif; border: 1px dashed #94a3b8; border-radius: 999px; padding: 7px 12px; min-width: 220px; }
.custom.on { border-style: solid; border-color: var(--ink); }
.track { width: 120px; } .tv { font-size: 12px; color: var(--muted); }
.lockup { display: inline-flex; align-items: center; gap: calc(var(--h) * .26); }
.lockup .m { height: var(--h); width: auto; display: block; flex: none; }
.wm { font-family: var(--wm-font), sans-serif; font-weight: var(--wm-weight); letter-spacing: var(--wm-track); color: var(--ink);
  -webkit-text-stroke: var(--wm-stroke, 0) currentColor; font-size: calc(var(--h) * .46 / .7); font-size-adjust: cap-height .7; line-height: 1; text-box: trim-both cap alphabetic; white-space: nowrap; }
.lockup.dark .wm { color: #fff; }
.lockup.stacked { flex-direction: column; gap: calc(var(--h) * .22); } .lockup.stacked .wm { font-size: calc(var(--h) * .28 / .7); }
.lockup.roomy { gap: calc(var(--h) * .42); }
.ms .lockup { display: flex; }
@media (max-width: 700px) { .tabs { grid-template-columns: 1fr; } .og, .play { flex: 1 1 100%; height: auto; padding: 24px 12px; } }
'''

if __name__ == '__main__':
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(build())
    print('wrote', OUT)
