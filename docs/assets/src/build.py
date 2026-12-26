#!/usr/bin/env python3
"""Fin OS showcase assets: generates HTML mockups (fictional demo data) into src/html/
and renders them with headless Chrome into ../*.png.  Run: python3 build.py"""
import os, math, subprocess, sys, html as H

ROOT = os.path.dirname(os.path.abspath(__file__))
OUTDIR = os.path.dirname(ROOT)
HTML = os.path.join(ROOT, "html")
os.makedirs(HTML, exist_ok=True)
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

# ───────────────────────── icons (24px stroke set) ─────────────────────────
IC = {
 "dashboard": '<rect x="3.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.8"/>',
 "bank": '<path d="M3 9.5 12 4l9 5.5"/><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18"/>',
 "swap": '<path d="M4 8h15m-3-3 3 3-3 3M20 16H5m3-3-3 3 3 3"/>',
 "inbox": '<path d="M3.5 13.5 6 5h12l2.5 8.5V19a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1z"/><path d="M3.5 13.5H9a3 3 0 0 0 6 0h5.5"/>',
 "trend": '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
 "calendar": '<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
 "spark": '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM18 16l.8 2.2L21 19l-2.2.8L18 22l-.8-2.2L15 19l2.2-.8z"/>',
 "wallet": '<rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10h18M16 14.5h2"/>',
 "repeat": '<path d="M17 3l3 3-3 3M4 11V9a3 3 0 0 1 3-3h13M7 21l-3-3 3-3M20 13v2a3 3 0 0 1-3 3H4"/>',
 "target": '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
 "bars": '<path d="M6 20V12M12 20V5M18 20v-5"/>',
 "settings": '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
 "search": '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
 "bell": '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0"/>',
 "undo": '<path d="M9 8 4.5 12.5 9 17M5 12.5h9a5 5 0 0 1 5 5"/>',
 "eye": '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
 "moon": '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/>',
 "sun": '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
 "chev": '<path d="m9 6 6 6-6 6"/>',
 "chevd": '<path d="m6 9 6 6 6-6"/>',
 "chevl": '<path d="m15 6-6 6 6 6"/>',
 "filter": '<path d="M5 8h14M8 12h8M11 16h2"/>',
 "tag": '<path d="M3.5 12.5V4.5a1 1 0 0 1 1-1h8l8 8a1 1 0 0 1 0 1.4l-7.1 7.1a1 1 0 0 1-1.4 0z"/><circle cx="8.5" cy="8.5" r="1.3"/>',
 "more": '<circle cx="5" cy="12" r="1.5" fill="currentColor"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><circle cx="19" cy="12" r="1.5" fill="currentColor"/>',
 "arrow": '<path d="M7 17 17 7M8 7h9v9"/>',
 "check": '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
 "info": '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8h.01"/>',
 "home": '<path d="M4 11 12 4l8 7v8.5a.5.5 0 0 1-.5.5H15v-6H9v6H4.5a.5.5 0 0 1-.5-.5z"/>',
 "down": '<path d="M7 7l10 10M17 8v9H8"/>',
}
def ic(name, size=18, sw=1.7, cls=""):
    return f'<svg class="ic {cls}" width="{size}" height="{size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="{sw}" stroke-linecap="round" stroke-linejoin="round">{IC[name]}</svg>'

def logo(size=36, dark=False):
    bg, fg = ("#f5f1e8", "#17130e") if dark else ("#17130e", "#fff")
    return (f'<svg width="{size}" height="{size}" viewBox="0 0 32 32"><rect width="32" height="32" rx="9" fill="{bg}"/>'
            f'<rect x="9" y="8" width="4" height="16" rx="2" fill="{fg}"/><rect x="9" y="8" width="14" height="4" rx="2" fill="{fg}"/>'
            f'<rect x="9" y="14" width="10" height="4" rx="2" fill="{fg}"/><circle cx="22" cy="22" r="2.6" fill="#eb6834"/></svg>')

# ───────────────────────── formatting ─────────────────────────
def money(v, d=2, sign=False, cur="$"):
    s = f"{abs(v):,.{d}f}"
    pre = "−" if v < 0 else ("+" if sign else "")
    return f"{pre}{cur}{s}"
def big(v):
    w, c = f"{v:,.2f}".split(".")
    return f'<span class="cur">$</span>{w}<span class="cents">.{c}</span>'

# ───────────────────────── demo data (fictional) ─────────────────────────
USER = "Sam"
CHECKING, SAV1, SAV2, INVEST, STUD, CAR = 6313.00, 12858.80, 5000.00, 24524.00, -16990.00, -6284.00
CASH = CHECKING + SAV1 + SAV2          # 24,171.80
ASSETS = CASH + INVEST
DEBT = -(STUD + CAR)
NET = ASSETS - DEBT
MONTHS = ["Nov", "Dec", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct"]
INC = [2810.0] * 11 + [0.0]
OUT = [1925, 2140, 1880, 1810, 1960, 1895, 1840, 1930, 1905, 1870, 1890, 1247]
# calendar projection for October 2026 (today = Sun Oct 4)
EV = {5: ("Brightside Energy", -94.0), 9: ("Cloudline", -14.99), 12: ("Orbit Fitness", -39.0), 15: ("Mobile plan", -32.0),
      19: ("Sample Bank fee", -4.0), 24: ("Northwind Studio payroll", 2810.0), 26: ("Auto insurance", -118.0)}
BAL = {}
b = CHECKING
for d in range(1, 32):
    if d >= 5 and d <= 31:
        b -= 17.5
        if d in EV: b += EV[d][1]
    BAL[d] = b
BAL[1] = BAL[2] = 6325.0; BAL[3] = BAL[4] = CHECKING
LOW_D = min((d for d in BAL if d >= 4), key=lambda d: BAL[d])
LOW = BAL[LOW_D]

# ───────────────────────── CSS ─────────────────────────
CSS = """
@font-face{font-family:Geist;src:url('../fonts/geist-latin-wght-normal.woff2') format('woff2');font-weight:100 900}
*{box-sizing:border-box;margin:0;padding:0}
:root{--font:Geist,ui-sans-serif,system-ui,sans-serif;--bg:#f4f2ec;--surface:#fff;--surface2:#faf8f3;--line:rgba(30,24,12,.09);--line2:rgba(30,24,12,.17);
--ink:#17130e;--ink2:#4d483f;--ink3:#6f695f;--pos:#0c8a5f;--pos-bg:#e1f4ec;--neg:#d4551f;--blue:#2a6fdb;--blue2:#79aaf0;--blue3:#b7d0f7;
--grn:#1aa37a;--org:#eb6834;--chip:#f0ece2;--warn-bg:#fbefd2;--warn:#8a5a00;--shadow:0 1px 2px rgba(30,24,12,.05),0 0 0 1px rgba(30,24,12,.04);--pillsel:#fff;--track:#ebe7dc;--gray1:#58534a;--gray2:#8d877b;--gray3:#bdb7aa}
.dark{--bg:#100f0c;--surface:#191712;--surface2:#1f1c17;--line:rgba(255,246,228,.09);--line2:rgba(255,246,228,.18);--ink:#f5f1e8;--ink2:#c9c3b6;--ink3:#a09a8e;
--pos:#3fd29c;--pos-bg:#12332a;--neg:#f0794a;--blue:#4b97ff;--blue2:#2f78e0;--blue3:#2358a8;--grn:#1fb286;--chip:#262219;--warn-bg:#3a2d10;--warn:#f2b64b;--shadow:0 0 0 1px rgba(255,246,228,.08);--pillsel:#2b2720;--track:#2a261e;--gray1:#d7d1c3;--gray2:#9b958a;--gray3:#6a655b}
html,body{width:100%;height:100%;overflow:hidden}
body{font-family:var(--font);background:var(--bg);color:var(--ink);-webkit-font-smoothing:antialiased;font-feature-settings:'tnum' 1,'cv11' 1;letter-spacing:-.005em}
.app{display:grid;grid-template-columns:244px 1fr;width:1440px;height:900px;overflow:hidden}
.side{padding:20px 12px 16px;display:flex;flex-direction:column;border-right:1px solid var(--line);height:900px}
.brand{display:flex;align-items:center;gap:12px;padding:4px 12px 26px;font-weight:600;font-size:18px;letter-spacing:-.02em}
.nav a{display:flex;align-items:center;gap:13px;height:39px;padding:0 13px;border-radius:12px;font-size:15px;color:var(--ink2);font-weight:450;margin-bottom:0}
.nav a.on{background:var(--surface);box-shadow:0 0 0 1px var(--line2),0 1px 2px rgba(0,0,0,.04);color:var(--ink);font-weight:550}
.dark .nav a.on{background:var(--surface)}
.nav a .ic{color:var(--ink3)}.nav a.on .ic{color:var(--ink)}
.nav .gap{height:22px}
.badge{margin-left:auto;background:var(--warn-bg);color:var(--warn);font-size:12px;font-weight:600;border-radius:99px;padding:2px 8px}
.side .sp{flex:1}
.status{background:var(--surface);border-radius:14px;padding:11px 14px;box-shadow:0 0 0 1px var(--line);font-size:13px;color:var(--ink3);margin-bottom:12px;display:flex;gap:10px;align-items:flex-start}
.status b{display:block;color:var(--ink);font-size:13.5px;font-weight:600}
.dot{width:8px;height:8px;border-radius:50%;background:#f0a81a;margin-top:6px;flex:none}
.dot.g{background:var(--grn)}
.main{padding:30px 40px 0 40px;position:relative;min-width:0}
.top{display:flex;align-items:flex-start;justify-content:space-between;margin-bottom:22px}
h1{font-size:30px;font-weight:620;letter-spacing:-.03em;line-height:1.1}
.sub{color:var(--ink3);font-size:15px;margin-top:6px}
.tools{display:flex;gap:9px;align-items:center}
.search{display:flex;align-items:center;gap:10px;background:var(--surface);box-shadow:0 0 0 1px var(--line);border-radius:14px;height:40px;padding:0 12px;width:330px;color:var(--ink3);font-size:14px}
.search kbd{margin-left:auto;font:500 12px var(--font);background:var(--chip);border-radius:7px;padding:3px 8px;color:var(--ink3)}
.ib{width:40px;height:40px;border-radius:14px;background:var(--surface);box-shadow:0 0 0 1px var(--line);display:grid;place-items:center;color:var(--ink2);position:relative}
.ib i{position:absolute;top:9px;right:10px;width:7px;height:7px;border-radius:50%;background:var(--org)}
.card{background:var(--surface);border-radius:22px;box-shadow:var(--shadow);padding:22px 24px;position:relative;min-width:0}
.ct{font-size:15px;font-weight:600;letter-spacing:-.01em}
.cs{font-size:13.5px;color:var(--ink3);margin-top:4px}
.row{display:flex;align-items:center}
.pills{display:inline-flex;background:var(--chip);border-radius:12px;padding:3px;gap:2px}
.pills span{padding:6px 13px;border-radius:9px;font-size:13.5px;font-weight:550;color:var(--ink3)}
.pills span.on{background:var(--pillsel);color:var(--ink);box-shadow:0 1px 2px rgba(0,0,0,.12)}
.sq{width:36px;height:36px;border-radius:12px;box-shadow:0 0 0 1px var(--line);display:grid;place-items:center;color:var(--ink2);background:var(--surface)}
.bignum{font-size:60px;font-weight:650;letter-spacing:-.045em;line-height:1}
.bignum .cur{font-size:30px;font-weight:500;color:var(--ink3);margin-right:6px;vertical-align:.55em;letter-spacing:0}
.bignum .cents{font-size:30px;font-weight:500;color:var(--ink3);letter-spacing:-.02em}
.delta{display:inline-flex;align-items:center;gap:6px;background:var(--pos-bg);color:var(--pos);font-weight:600;font-size:13.5px;border-radius:99px;padding:5px 12px}
.bar{height:9px;border-radius:99px;display:flex;gap:2px;overflow:hidden}
.bar i{display:block;height:100%}
.leg{display:flex;gap:16px;font-size:13px;color:var(--ink2);margin-top:9px}
.leg b{font-weight:600;color:var(--ink);margin-left:5px}
.leg s{display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:7px;text-decoration:none}
.tile{background:var(--surface2);box-shadow:0 0 0 1px var(--line);border-radius:16px;padding:14px 16px}
.dark .tile{background:var(--surface2)}
.tile small{display:block;font-size:13px;color:var(--ink2);margin-bottom:8px}
.tile b{font-size:21px;font-weight:620;letter-spacing:-.02em}
.tab{font-feature-settings:'tnum' 1}
.pos{color:var(--pos)}.neg{color:var(--ink)}
.chip{display:inline-flex;align-items:center;gap:6px;border-radius:99px;padding:5px 12px;font-size:12.5px;font-weight:600;white-space:nowrap}
.mono{width:40px;height:40px;border-radius:50%;display:grid;place-items:center;font-weight:700;font-size:16px;color:#fff;flex:none}
svg text{font-family:var(--font)}
"""

NAV = [("dashboard","Dashboard"),("bank","Accounts"),("swap","Transactions"),("inbox","Review"),("trend","Cash flow"),("calendar","Calendar"),None,
       ("spark","Insights"),("wallet","Budget"),("repeat","Recurring"),("target","Goals"),("bars","Reports")]

def sidebar(active, dark):
    items = ""
    for n in NAV:
        if n is None: items += '<div class="gap"></div>'; continue
        k, label = n
        b = '<span class="badge">3</span>' if label == "Review" else ""
        items += f'<a class="{"on" if label==active else ""}">{ic(k,19)}<span>{label}</span>{b}</a>'
    return (f'<aside class="side"><div class="brand">{logo(36,dark)}Fin OS</div><nav class="nav">{items}</nav><div class="sp"></div>'
            f'<div class="status"><span class="dot"></span><div><b>Attention needed</b>Synced today 04:15</div></div>'
            f'<div class="nav"><a>{ic("settings",19)}<span>Settings</span></a></div></aside>')

def tools(dark):
    return (f'<div class="tools"><div class="search">{ic("search",17)}Search pages and actions<kbd>Ctrl K</kbd></div>'
            f'<div class="ib">{ic("bell",18)}<i></i></div><div class="ib">{ic("undo",18)}</div><div class="ib">{ic("eye",18)}</div>'
            f'<div class="ib">{ic("sun" if dark else "moon",18)}</div></div>')

def page(title, subtitle, active, body, dark, toolbar=True, extra_css=""):
    th = "dark" if dark else "light"
    t = tools(dark) if toolbar else ""
    return (f'<!doctype html><html lang="en" class="{th}"><head><meta charset="utf-8"><title>{title}</title><style>{CSS}{extra_css}</style></head>'
            f'<body class="{th}"><div class="app">{sidebar(active,dark)}<main class="main"><div class="top"><div><h1>{title}</h1><div class="sub">{subtitle}</div></div>{t}</div>{body}</main></div></body></html>'
            .replace('<html lang="en" class="light">', '<html lang="en">'))

# ───────────────────────── chart helpers ─────────────────────────
def line_chart(w, h, dark, ys=(21000, 26000), ticks=(21000, 22000, 23000, 24000, 25000, 26000), xl=("Jul","Aug","Sep","Oct"), end_dot=True):
    # hand-shaped monthly cycle: payday jump, then gradual spend-down
    seg = [(0, 22450), (4, 22200), (14, 21740), (15, 24560), (18, 24220), (24, 24150), (25, 23050), (35, 22750), (45, 22250), (46, 25080), (49, 24820),
           (56, 24820), (57, 23700), (68, 23200), (80, 22930), (81, 25740), (84, 25400), (90, 25400), (91, 24220), (92, 24171)]
    pl, pr, pt, pb = 52, 8, 8, 28
    iw, ih = w - pl - pr, h - pt - pb
    X = lambda i: pl + i / 92 * iw
    Y = lambda v: pt + (ys[1] - v) / (ys[1] - ys[0]) * ih
    # small wobble to look organic
    pts = []
    for (i0, v0), (i1, v1) in zip(seg, seg[1:]):
        for i in range(i0, i1):
            t = (i - i0) / max(1, i1 - i0)
            v = v0 + (v1 - v0) * t + (math.sin(i * 1.7) * 18 if i1 - i0 > 3 else 0)
            pts.append((i, v))
    pts.append(seg[-1])
    d = "M" + " L".join(f"{X(i):.1f},{Y(v):.1f}" for i, v in pts)
    area = d + f" L{X(92):.1f},{Y(ys[0]):.1f} L{X(0):.1f},{Y(ys[0]):.1f}Z"
    grid = "".join(f'<line x1="{pl}" x2="{w-pr}" y1="{Y(t):.1f}" y2="{Y(t):.1f}" stroke="var(--line)"/><text x="{pl-10}" y="{Y(t)+4:.1f}" text-anchor="end" font-size="12.5" fill="var(--ink3)">{t:,}</text>' for t in ticks)
    xs = "".join(f'<text x="{X(p):.0f}" y="{h-6}" text-anchor="middle" font-size="12.5" fill="var(--ink3)">{l}</text>' for p, l in zip((12, 45, 76, 90), xl))
    return (f'<svg width="{w}" height="{h}" viewBox="0 0 {w} {h}"><defs><linearGradient id="ga" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="var(--blue)" stop-opacity=".2"/><stop offset="1" stop-color="var(--blue)" stop-opacity="0"/></linearGradient></defs>'
            f'{grid}{xs}<path d="{area}" fill="url(#ga)"/><path d="{d}" fill="none" stroke="var(--blue)" stroke-width="2.4" stroke-linejoin="round"/>'
            f'<circle cx="{X(92):.1f}" cy="{Y(24171):.1f}" r="5" fill="var(--blue)"/></svg>')

def bars_chart(w, h, vals_in, vals_out, labels, ymax=3000, step=1000, bw=14, gap=0):
    pl, pr, pt, pb = 46, 6, 8, 28
    iw, ih = w - pl - pr, h - pt - pb
    n = len(labels)
    Y = lambda v: pt + (1 - v / ymax) * ih
    g = ""
    for t in range(0, ymax + 1, step):
        g += f'<line x1="{pl}" x2="{w-pr}" y1="{Y(t):.1f}" y2="{Y(t):.1f}" stroke="var(--line)"/><text x="{pl-10}" y="{Y(t)+4:.1f}" text-anchor="end" font-size="12.5" fill="var(--ink3)">{t:,}</text>'
    s = ""
    for i, l in enumerate(labels):
        cx = pl + (i + .5) * iw / n
        a, o = vals_in[i], vals_out[i]
        if a: s += f'<rect x="{cx-bw-1:.1f}" y="{Y(a):.1f}" width="{bw}" height="{Y(0)-Y(a):.1f}" rx="2.5" fill="var(--grn)"/>'
        s += f'<rect x="{cx+1:.1f}" y="{Y(o):.1f}" width="{bw}" height="{Y(0)-Y(o):.1f}" rx="2.5" fill="var(--org)"/>'
        s += f'<text x="{cx:.1f}" y="{h-8}" text-anchor="middle" font-size="12.5" fill="var(--ink3)">{l}</text>'
    return f'<svg width="{w}" height="{h}" viewBox="0 0 {w} {h}">{g}{s}</svg>'

def spark_cum(w, h):
    pl, pr, pt, pb = 46, 6, 8, 24
    iw, ih = w - pl - pr, h - pt - pb
    Y = lambda v: pt + (2000 - v) / 1000 * ih
    X = lambda d: pl + d / 31 * iw
    avg = [1130 + d * 24.5 + math.sin(d / 3) * 9 for d in range(32)]
    cur = [(1, 1182.77), (2, 1197.76), (3, 1215.36), (4, 1247.0)]
    g = "".join(f'<line x1="{pl}" x2="{w-pr}" y1="{Y(t):.1f}" y2="{Y(t):.1f}" stroke="var(--line)"/><text x="{pl-10}" y="{Y(t)+4:.1f}" text-anchor="end" font-size="12.5" fill="var(--ink3)">{t:,}</text>' for t in (1000, 1500, 2000))
    pa = "M" + " L".join(f"{X(d):.1f},{Y(min(2000,max(1000,v))):.1f}" for d, v in enumerate(avg) if d)
    pc = "M" + " L".join(f"{X(d):.1f},{Y(v):.1f}" for d, v in cur)
    xs = "".join(f'<text x="{X(d):.0f}" y="{h-4}" text-anchor="middle" font-size="12.5" fill="var(--ink3)">{d}</text>' for d in (1, 8, 15, 22, 29))
    return (f'<svg width="{w}" height="{h}" viewBox="0 0 {w} {h}">{g}{xs}<path d="{pa}" fill="none" stroke="var(--gray2)" stroke-width="2.2"/>'
            f'<path d="{pc}" fill="none" stroke="var(--org)" stroke-width="2.8" stroke-linecap="round"/><circle cx="{X(4):.1f}" cy="{Y(1247):.1f}" r="5" fill="var(--org)"/></svg>')

# ───────────────────────── pages ─────────────────────────
def dashboard(dark):
    inv, sav, chk = INVEST / ASSETS * 100, (SAV1 + SAV2) / ASSETS * 100, CHECKING / ASSETS * 100
    sl, car = -STUD / DEBT * 100, -CAR / DEBT * 100
    body = f"""
<div style="display:grid;grid-template-columns:1.52fr 1fr;gap:20px">
 <div class="card" style="height:423px">
  <div class="row" style="justify-content:space-between"><div class="ct">On your accounts</div>
   <div class="row" style="gap:10px"><div class="pills"><span>1M</span><span class="on">3M</span><span>6M</span><span>1Y</span></div><div class="sq">{ic('filter',17)}</div></div></div>
  <div class="bignum" style="margin-top:22px">{big(CASH)}</div>
  <div style="margin-top:14px"><span class="delta">{ic('arrow',15,2)}+$1,746 since Jul 4</span></div>
  <div style="margin:12px 0 0 -8px">{line_chart(578,208,dark)}</div>
 </div>
 <div class="card" style="height:423px">
  <div class="row" style="justify-content:space-between"><div class="ct">Net worth</div><div class="ct row" style="gap:6px">Accounts {ic('chev',15,2)}</div></div>
  <div class="bignum" style="margin-top:18px;font-size:56px">{big(NET)}</div>
  <div class="cs" style="margin-top:12px;font-size:14.5px">Assets minus debt, as of October 4, 2026.</div>
  <div class="row" style="justify-content:space-between;margin:20px 0 10px"><b style="font-weight:600">Assets</b><b style="font-size:16px;font-weight:620">{money(ASSETS,0)}</b></div>
  <div class="bar"><i style="width:{inv}%;background:var(--blue)"></i><i style="width:{sav}%;background:var(--blue2)"></i><i style="width:{chk}%;background:var(--blue3)"></i></div>
  <div class="leg"><span><s style="background:var(--blue)"></s>Investments<b>{inv:.0f}%</b></span><span><s style="background:var(--blue2)"></s>Savings<b>{sav:.0f}%</b></span><span><s style="background:var(--blue3)"></s>Checking<b>{chk:.0f}%</b></span></div>
  <div class="row" style="justify-content:space-between;margin:20px 0 10px"><b style="font-weight:600">Debt</b><b style="font-size:16px;font-weight:620">{money(DEBT,0)}</b></div>
  <div class="bar"><i style="width:{sl}%;background:var(--gray1)"></i><i style="width:{car}%;background:var(--gray2)"></i></div>
  <div class="leg"><span><s style="background:var(--gray1)"></s>Student loan<b>{sl:.0f}%</b></span><span><s style="background:var(--gray2)"></s>Car loan<b>{car:.0f}%</b></span></div>
  <div class="row" style="gap:10px;margin-top:20px;color:var(--ink3);font-size:13.5px;align-items:flex-start">{ic('info',17)}<span><b style="color:var(--ink);font-weight:600">Property (demo)</b> $210,000. Illustration only; not included in net worth yet.</span></div>
 </div>
</div>
<div style="display:grid;grid-template-columns:1.52fr 1fr;gap:20px;margin-top:20px">
 <div class="card" style="height:300px;padding-bottom:10px">
  <div class="row" style="justify-content:space-between"><div><div class="ct">October so far</div><div class="cs">Cumulative spending per day, compared with the 3-month average</div></div><div class="sq">{ic('filter',17)}</div></div>
  <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-top:14px">
   <div class="tile"><small>In</small><b>$0</b></div><div class="tile"><small>Spent</small><b>$1,247</b></div><div class="tile"><small>Left over</small><b>−$1,247</b></div></div>
  <div class="leg" style="margin:10px 0 0"><span style="color:var(--org)">▬</span><span style="margin-left:-8px">This month</span><span style="color:var(--gray2)">▬</span><span style="margin-left:-8px">3-month average</span></div>
  <div style="margin-left:-8px;margin-top:-2px">{spark_cum(582,118)}</div>
 </div>
 <div class="card" style="height:300px">
  <div class="row" style="justify-content:space-between"><div><div class="ct">Cash flow</div><div class="cs">In and out per month</div></div><div class="ct row" style="gap:6px">Details {ic('chev',15,2)}</div></div>
  <div class="leg" style="margin:12px 0 0"><span><s style="background:var(--grn)"></s>In</span><span><s style="background:var(--org)"></s>Out</span></div>
  <div style="margin-left:-6px;margin-top:4px">{bars_chart(420,186,INC,OUT,MONTHS,bw=9)}</div>
 </div>
</div>"""
    return page(f"Good morning, {USER}", "Sunday, October 4 · this is where your money stands", "Dashboard", body, dark)

TX = [
 ("Yesterday", [("Northwind Market", "Checking · Card payment", "Groceries", -31.64, "#e0a526", "N", True), ("Metro Transit", "Credit card · Monthly pass top-up", None, -12.40, "#2d7fd0", "M", False)]),
 ("Friday, October 2", [("Cloudline", "Credit card · Subscription", None, -14.99, "#6d4fd0", "C", False), ("Harbor Coffee", "Checking · Card payment", "Eating out", -5.20, "#a8672b", "H", True)]),
 ("Thursday, October 1", [("Maple Apartments", "Checking · Rent, October 2026", "Rent", -1100.00, "#c4568d", "⌂", True), ("Northwind Market", "Checking · Card payment", "Groceries", -82.77, "#e0a526", "N", True),
                          ("Hill Street Bakery", "Savings · Card payment", None, -18.75, "#3b8a6e", "B", False)]),
 ("Monday, September 28", [("Unknown counterparty", "Buffer account", "Other income", 3.15, "#bd9a52", "↙", True), ("Brightline Books", "Checking · Split", "Shopping", -40.00, "#2d4fa8", "B", True),
                           ("Brightline Books", "Checking · Split", "Unknown", -20.00, "#2d4fa8", "B", True)]),
]
CATC = {"Groceries": ("#fde3e3", "#b22a2a", "#3a1717", "#ff9b9b"), "Rent": ("#fbe4ee", "#a8326a", "#3a1727", "#ff9bc6"), "Eating out": ("#e3f1fb", "#1e6aa8", "#13293a", "#8cc6f5"),
        "Other income": ("#fbf0cf", "#8a6a00", "#3a2f10", "#f0cb6a"), "Shopping": ("#ece6fb", "#5b3fb3", "#24193e", "#bfa8ff"), "Unknown": ("#fbe4ee", "#a8326a", "#3a1727", "#ff9bc6")}
def cat_chip(c, dark):
    if c is None:
        return f'<span class="chip" style="background:var(--warn-bg);color:var(--warn)">{ic("tag",14,2)}Categorize</span>'
    a, b, ad, bd = CATC[c]
    return f'<span class="chip" style="background:{ad if dark else a};color:{bd if dark else b}">{c}</span>'

def transactions(dark):
    rows = ""
    for day, items in TX:
        rows += f'<div style="font-size:13.5px;font-weight:600;color:var(--ink2);padding:16px 0 8px 16px">{day}</div>'
        for name, meta, cat, amt, col, ch, ok in items:
            cls = "pos" if amt > 0 else ""
            rows += (f'<div class="row" style="padding:9px 16px;gap:16px"><div class="mono" style="background:{col}">{ch}</div>'
                     f'<div style="flex:1"><div style="font-weight:600;font-size:15px">{name}</div><div style="font-size:13px;color:var(--ink3);margin-top:2px">{meta}</div></div>'
                     f'<div style="width:190px">{cat_chip(cat,dark)}</div><div class="tab {cls}" style="width:120px;text-align:right;font-weight:620;font-size:15.5px">{money(amt,2,True) if amt>0 else money(amt)}</div></div>')
    filters = "".join(f'<div class="row" style="gap:8px;background:var(--surface);box-shadow:0 0 0 1px var(--line);border-radius:12px;padding:0 14px;height:38px;font-size:14px;font-weight:550">{f}{ic("chevd",15,2)}</div>' for f in ("Period", "Account", "Category", "Type", "Amount", "One-off"))
    body = f"""
<div class="search" style="width:100%;height:46px;font-size:15px;border-radius:15px">{ic('search',18)}Search by name, note, category or amount<kbd>/</kbd></div>
<div class="row" style="gap:10px;margin-top:14px">{filters}</div>
<div style="font-size:13.5px;color:var(--ink2);margin:16px 0 14px;display:flex;gap:22px"><span>In <b>$61,284</b></span><span>Spent <b>$42,716</b></span><span style="color:var(--warn)">Not categorized yet <b>−$55</b></span><span style="color:var(--ink3)">1 transaction is scheduled for later and does not count yet</span></div>
<div class="card" style="padding:4px 12px 4px;height:680px;overflow:hidden;border-radius:22px 22px 0 0">{rows}</div>"""
    return page("Transactions", "846 transactions", "Transactions", body, dark, extra_css=".top{margin-bottom:18px}")

def calendar(dark):
    first_dow = 3  # Oct 1 2026 is a Thursday -> index 3 (Mon=0)
    heads = "".join(f'<div style="text-align:center;font-size:12.5px;font-weight:650;color:var(--ink3);letter-spacing:.06em;padding:8px 0">{d}</div>' for d in ("MON","TUE","WED","THU","FRI","SAT","SUN"))
    cells = "".join('<div></div>' for _ in range(first_dow))
    for d in range(1, 32):
        past = d <= 4
        today = d == 4
        bal = BAL[d]
        ev = ""
        if d == 1: ev = f'<div style="font-size:12.5px;color:var(--neg);margin-top:6px;font-weight:600">−$1,182.77</div>'
        elif d == 2: ev = '<div style="font-size:12px;color:var(--ink3);margin-top:6px">−$14.99</div>'
        elif d == 3: ev = '<div style="font-size:12px;color:var(--ink3);margin-top:6px">−$17.60</div>'
        elif d in EV:
            n, a = EV[d]
            col = "var(--pos)" if a > 0 else "var(--ink3)"
            ev = f'<div style="font-size:12px;color:{col};margin-top:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">≈ {n} {"+" if a>0 else "−"}${abs(a):,.0f}</div>'
        bd = "1.5px solid var(--ink)" if today else ("1px solid var(--line2)" if past else "1px dashed var(--line2)")
        low = f'<span style="color:var(--org)">▼ </span>' if d == LOW_D else ""
        cells += (f'<div style="border:{bd};border-radius:13px;height:98px;padding:10px 11px;background:{"var(--surface2)" if past else "transparent"}">'
                  f'<div class="row" style="justify-content:space-between"><b style="font-size:14px">{d}</b><span style="font-size:12.5px;color:var(--ink3)">{low}{"" if past else "≈ "}${bal:,.0f}</span></div>{ev}</div>')
    body = f"""
<div class="card" style="padding:24px 26px;height:760px">
 <div class="row" style="justify-content:space-between"><div><div class="ct" style="font-size:19px">October 2026</div><div class="cs">In $0 · out $1,247 · lowest expected balance ${LOW:,.0f} on Oct {LOW_D}</div></div>
  <div class="row" style="gap:8px"><div class="sq">{ic('chevl',16,2)}</div><div class="sq" style="width:auto;padding:0 18px;font-size:14px;font-weight:550;color:var(--ink3)">This month</div><div class="sq">{ic('chev',16,2)}</div></div></div>
 <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:8px;margin-top:10px">{heads}{cells}</div>
 <div style="border-top:1px solid var(--line);margin-top:14px;padding-top:12px;font-size:13px;color:var(--ink3)">The balance shown is that of your payment accounts at the end of the day. ≈ and a dashed outline mean expected: based on your recurring items and a typical month.</div>
</div>"""
    return page("Calendar", "Daily inflows and outflows, and where your balance is heading.", "Calendar", body, dark)

def sankey(w, h):
    # sources → categories (income 2,810)
    cats = [("Housing", 1100, "#c4568d"), ("Groceries", 390, "#e0a526"), ("Transport", 140, "#2d7fd0"), ("Subscriptions", 95, "#6d4fd0"), ("Other spending", 165, "#8d877b"), ("Saved", 920, "#1aa37a")]
    total = sum(c[1] for c in cats)
    sc = (h - 24 - 16 * (len(cats) - 1)) / total
    x0, x1, bw = 150, w - 170, 14
    out = f'<rect x="{x0}" y="10" width="{bw}" height="{total*sc+ (0)}" rx="4" fill="var(--grn)"/><text x="{x0-12}" y="{10+total*sc/2:.0f}" text-anchor="end" font-size="14" font-weight="600" fill="var(--ink)">Income</text><text x="{x0-12}" y="{10+total*sc/2+18:.0f}" text-anchor="end" font-size="12.5" fill="var(--ink3)">$2,810</text>'
    ys = 10; yd = 10
    for n, v, c in cats:
        hh = v * sc
        p = (f'M{x0+bw},{ys:.1f} C{(x0+x1)/2},{ys:.1f} {(x0+x1)/2},{yd:.1f} {x1},{yd:.1f} L{x1},{yd+hh:.1f} C{(x0+x1)/2},{yd+hh:.1f} {(x0+x1)/2},{ys+hh:.1f} {x0+bw},{ys+hh:.1f}Z')
        out += f'<path d="{p}" fill="{c}" opacity=".28"/><rect x="{x1}" y="{yd:.1f}" width="{bw}" height="{hh:.1f}" rx="4" fill="{c}"/>'
        out += f'<text x="{x1+bw+12}" y="{yd+hh/2+(-2 if hh>26 else 4):.1f}" font-size="13.5" font-weight="600" fill="var(--ink)">{n}</text>'
        if hh > 26: out += f'<text x="{x1+bw+12}" y="{yd+hh/2+15:.1f}" font-size="12.5" fill="var(--ink3)">${v:,}</text>'
        ys += hh; yd += hh + 16
    return f'<svg width="{w}" height="{h}" viewBox="0 0 {w} {h}">{out}</svg>'

def cashflow(dark):
    tin, tout = sum(INC), sum(OUT)
    over = tin - tout
    body = f"""
<div class="row" style="gap:12px;margin:-4px 0 18px"><div class="pills"><span class="on">Month</span><span>Quarter</span><span>Year</span></div><div class="pills"><span>6 mo</span><span class="on">12 mo</span><span>24 mo</span></div></div>
<div style="display:grid;grid-template-columns:1.9fr 1fr;gap:20px">
 <div class="card" style="height:392px"><div class="row" style="justify-content:space-between"><div><div class="ct">In and out</div><div class="cs">Click a period to highlight it, or choose from the table</div></div><div class="sq">{ic('filter',17)}</div></div>
  <div class="leg" style="margin:12px 0 0"><span><s style="background:var(--grn)"></s>In</span><span><s style="background:var(--org)"></s>Out</span></div>
  <div style="margin-left:-6px">{bars_chart(700,296,INC,OUT,[m.lower() for m in MONTHS],bw=14)}</div></div>
 <div class="card" style="height:392px;font-size:14.5px"><div class="ct">Full range</div><div class="cs">Last 12 months (November 2025 – October 2026)</div>
  <div style="margin-top:18px;display:grid;gap:12px">
   <div class="row" style="justify-content:space-between"><span>In</span><b class="tab">{money(tin)}</b></div><div class="row" style="justify-content:space-between"><span>Out</span><b class="tab">{money(tout)}</b></div>
   <div class="row" style="justify-content:space-between;border-top:1px solid var(--line);padding-top:12px"><b>Left over</b><b class="pos tab">{money(over,2,True)}</b></div>
   <div class="row" style="justify-content:space-between"><span>Savings rate</span><b class="tab">{over/tin*100:.1f}%</b></div></div>
  <div style="border-top:1px solid var(--line);margin-top:16px;padding-top:14px;color:var(--ink3);font-size:13.5px;line-height:1.5">Average left over per month<br><b class="pos" style="font-size:15px">+${over/11:,.0f}</b> · 11 full months</div>
  <div style="border-top:1px solid var(--line);margin-top:14px;padding-top:12px;font-size:13.5px;color:var(--ink3)">3 transactions do not count yet: no category.<div class="row" style="gap:6px;color:var(--ink);font-weight:600;margin-top:6px">Categorize {ic('chev',14,2)}</div></div></div>
</div>
<div style="display:grid;grid-template-columns:1.9fr 1fr;gap:20px;margin-top:20px">
 <div class="card" style="height:262px;padding-bottom:6px"><div class="ct">Where the money goes</div><div class="cs">A typical month, income to categories</div><div style="margin-top:2px">{sankey(690,206)}</div></div>
 <div class="card" style="height:262px"><div class="ct">Outlook: next 30 days</div><div class="cs">If your fixed items arrive as expected</div>
  <div style="display:grid;gap:10px;margin-top:14px;font-size:14px">
   <div class="row" style="justify-content:space-between"><span style="color:var(--ink2)">Now</span><b class="tab" style="font-size:17px">{money(CHECKING,0)}</b></div>
   <div class="row" style="justify-content:space-between"><span style="color:var(--ink2)">Lowest point, Oct {LOW_D}</span><b class="tab" style="font-size:17px">{money(LOW,0)}</b></div>
   <div class="row" style="justify-content:space-between"><span style="color:var(--ink2)">In 30 days</span><b class="tab pos" style="font-size:17px">{money(BAL[31]+2810*0+0,0)}</b></div></div></div>
</div>"""
    return page("Cash flow", "Does it add up? What came in, what went out, and where it went.", "Cash flow", body, dark, extra_css=".top{margin-bottom:20px}")

REC = [
 ("Maple Apartments", "Rent", "Monthly · 1st", "$1,100.00", "Fixed", "Oct 1", "#c4568d", "⌂", None),
 ("Northwind Studio payroll", "Salary", "Monthly · 24th", "$2,810.00", "Income", "Oct 24", "#1aa37a", "↙", None),
 ("Brightside Energy", "Utilities", "Monthly · 5th", "$88 – $104", "Varies", "Oct 5", "#e0a526", "B", None),
 ("Cloudline", "Subscription", "Monthly · 9th", "$14.99", "Price up +$2", "Oct 9", "#6d4fd0", "C", "up"),
 ("Orbit Fitness", "Subscription", "Monthly · 12th", "$39.00", "Fixed", "Oct 12", "#d0553a", "O", None),
 ("Mobile plan", "Utilities", "Monthly · 15th", "$32.00", "Fixed", "Oct 15", "#2d7fd0", "M", None),
 ("Auto insurance", "Insurance", "Quarterly · 26th", "$118.00", "Fixed", "Oct 26", "#3b8a6e", "A", None),
 ("Streamlight Media", "Subscription", "Monthly · 28th", "$11.99", "Expected, not seen", "Sep 28", "#8d4fb0", "S", "miss"),
]
def recurring(dark):
    rows = ""
    for n, cat, cad, amt, kind, nxt, col, ch, flag in REC:
        if flag == "up": chipx = f'<span class="chip" style="background:var(--warn-bg);color:var(--warn)">{ic("trend",14,2)}Price up +$2.00</span>'
        elif flag == "miss": chipx = '<span class="chip" style="background:rgba(212,85,31,.14);color:var(--neg)">Expected, not seen</span>'
        elif kind == "Income": chipx = '<span class="chip" style="background:var(--pos-bg);color:var(--pos)">Income</span>'
        else: chipx = f'<span class="chip" style="background:var(--chip);color:var(--ink2)">{kind}</span>'
        rows += (f'<div class="row" style="padding:12px 20px;gap:16px;border-top:1px solid var(--line)"><div class="mono" style="background:{col}">{ch}</div>'
                 f'<div style="flex:1.4"><b style="font-size:15px;font-weight:600">{n}</b><div style="font-size:13px;color:var(--ink3);margin-top:2px">{cat}</div></div>'
                 f'<div style="width:150px;font-size:14px;color:var(--ink2)">{cad}</div><div style="width:190px">{chipx}</div>'
                 f'<div style="width:100px;font-size:14px;color:var(--ink2)">Next {nxt}</div><div class="tab" style="width:110px;text-align:right;font-weight:620;font-size:15.5px;{"color:var(--pos)" if kind=="Income" else ""}">{amt}</div></div>')
    body = f"""
<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:16px">
 <div class="card" style="padding:18px 22px"><div class="cs" style="margin:0 0 8px">Fixed costs</div><b style="font-size:26px;letter-spacing:-.03em">$1,372<small style="font-size:15px;color:var(--ink3);font-weight:500"> /mo</small></b></div>
 <div class="card" style="padding:18px 22px"><div class="cs" style="margin:0 0 8px">Subscriptions</div><b style="font-size:26px;letter-spacing:-.03em">$65<small style="font-size:15px;color:var(--ink3);font-weight:500"> /mo</small></b></div>
 <div class="card" style="padding:18px 22px"><div class="cs" style="margin:0 0 8px">Income</div><b class="pos" style="font-size:26px;letter-spacing:-.03em">$2,810<small style="font-size:15px;color:var(--ink3);font-weight:500"> /mo</small></b></div>
 <div class="card" style="padding:18px 22px"><div class="cs" style="margin:0 0 8px">Needs attention</div><b style="font-size:26px;letter-spacing:-.03em;color:var(--warn)">2</b></div></div>
<div class="card" style="padding:8px 0 0;margin-top:20px;height:612px;overflow:hidden"><div class="row" style="padding:14px 20px 12px;justify-content:space-between"><div class="ct">All recurring items</div><div class="pills"><span class="on">All</span><span>Fixed</span><span>Subscriptions</span><span>Income</span></div></div>{rows}</div>"""
    return page("Recurring", "Fixed costs, subscriptions and income, recognized automatically.", "Recurring", body, dark, extra_css=".top{margin-bottom:20px}")

def budget(dark):
    layers = [
     ("Fixed costs", "Rent, utilities, insurance, subscriptions", 1372, 1372, [("Rent", 1100, 1100), ("Utilities", 120, 126), ("Insurance", 118, 118), ("Subscriptions", 65, 65)], "var(--ink)"),
     ("Non-monthly costs", "Set aside every month for what is due later", 310, 310, [("Annual insurance", 95, 95), ("Travel", 120, 120), ("Gifts", 60, 60), ("Repairs", 35, 35)], "var(--blue)"),
     ("Free portion", "What is left for everything else", 1128, 612, [("Groceries", 420, 390), ("Eating out", 150, 62), ("Transport", 160, 112), ("Shopping", 200, 48)], "var(--grn)")]
    cols = ""
    for t, s, plan, used, items, c in layers:
        rows = ""
        for n, p, u in items:
            pct = min(100, u / p * 100)
            over = u > p
            rows += (f'<div style="margin-top:22px"><div class="row" style="justify-content:space-between;font-size:14px"><span style="font-weight:550">{n}</span><span class="tab" style="color:var(--ink2)">${u:,} <span style="color:var(--ink3)">of ${p:,}</span></span></div>'
                     f'<div style="height:8px;border-radius:9px;background:var(--track);margin-top:7px"><div style="width:{pct:.0f}%;height:100%;border-radius:9px;background:{"var(--org)" if over else c}"></div></div></div>')
        cols += (f'<div class="card" style="height:470px"><div class="ct" style="font-size:17px">{t}</div><div class="cs">{s}</div>'
                 f'<div style="font-size:34px;font-weight:650;letter-spacing:-.04em;margin-top:18px">${plan:,}<small style="font-size:15px;color:var(--ink3);font-weight:500"> planned</small></div>'
                 f'<div style="font-size:14px;color:var(--ink2);margin-top:4px">${used:,} used so far</div>{rows}</div>')
    body = f"""
<div class="row" style="gap:12px;margin:-4px 0 18px;justify-content:space-between"><div class="pills"><span class="on">October</span><span>September</span><span>August</span></div>
 <div class="chip" style="background:var(--pos-bg);color:var(--pos);font-size:13.5px;padding:7px 14px">{ic('check',15,2.2)}Based on your own averages</div></div>
<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:20px">{cols}</div>
<div class="card" style="margin-top:20px;height:112px;padding:20px 26px"><div class="row" style="justify-content:space-between"><div><div class="ct">Month total</div><div class="cs">Planned $2,810 · used $1,247 · one-off expenses excluded from averages</div></div><b style="font-size:26px;letter-spacing:-.03em;color:var(--pos)">$1,563 left</b></div>
 <div style="height:9px;border-radius:9px;background:var(--track);margin-top:16px;overflow:hidden;display:flex"><i style="width:44%;background:var(--ink)"></i></div></div>"""
    return page("Budget", "Flexible, in three layers. A proposal from your own averages.", "Budget", body, dark, extra_css=".top{margin-bottom:20px}")

def accounts(dark):
    groups = [
     ("Checking", [("Everyday Checking", "Sample Bank · ••4821", CHECKING, "#2d7fd0", True)]),
     ("Savings", [("Rainy-day Savings", "Sample Bank · ••7710", SAV1, "#3b8a6e", True), ("Travel Fund", "Sample Bank · ••7711", SAV2, "#3b8a6e", True)]),
     ("Investments", [("Index Portfolio", "Sample Brokerage · ••0093", INVEST, "#6d4fd0", True)]),
     ("Debt", [("Student Loan", "Sample Lending", STUD, "#8d877b", True), ("Car Loan", "Sample Lending", CAR, "#8d877b", False)])]
    g = ""
    for t, accs in groups:
        sm = sum(a[2] for a in accs)
        g += f'<div class="row" style="justify-content:space-between;padding:16px 20px 6px;font-size:13.5px;font-weight:600;color:var(--ink2)"><span>{t}</span><span class="tab">{money(sm)}</span></div>'
        for n, meta, v, col, ok in accs:
            chk = (f'<span class="chip" style="background:var(--pos-bg);color:var(--pos)">{ic("check",14,2.3)}Matches the bank</span>' if ok else
                   '<span class="chip" style="background:var(--warn-bg);color:var(--warn)">Check due</span>')
            g += (f'<div class="row" style="padding:10px 20px;gap:16px"><div class="mono" style="background:{col}">{n[0]}</div><div style="flex:1"><b style="font-weight:600;font-size:15px">{n}</b><div style="font-size:13px;color:var(--ink3);margin-top:2px">{meta}</div></div>'
                  f'<div style="width:190px">{chk}</div><div class="tab" style="width:130px;text-align:right;font-weight:620;font-size:16px">{money(v)}</div></div>')
    body = f"""
<div style="display:grid;grid-template-columns:1.75fr 1fr;gap:20px">
 <div class="card" style="padding:6px 0 10px;height:660px;overflow:hidden">{g}</div>
 <div style="display:grid;gap:20px;align-content:start">
  <div class="card" style="height:300px"><div class="ct">Net worth</div><div class="bignum" style="font-size:50px;margin-top:16px">{big(NET)}</div>
   <div style="display:grid;gap:10px;margin-top:22px;font-size:14.5px"><div class="row" style="justify-content:space-between"><span style="color:var(--ink2)">Assets</span><b class="tab">{money(ASSETS)}</b></div><div class="row" style="justify-content:space-between"><span style="color:var(--ink2)">Debt</span><b class="tab">{money(-DEBT)}</b></div></div>
   <div class="bar" style="margin-top:20px;height:10px"><i style="width:{ASSETS/(ASSETS+DEBT)*100:.0f}%;background:var(--blue)"></i><i style="width:{DEBT/(ASSETS+DEBT)*100:.0f}%;background:var(--gray2)"></i></div></div>
  <div class="card" style="height:340px"><div class="ct">Daily reconciliation</div><div class="cs">Fin OS recalculates every balance and compares it with what the bank reports.</div>
   <div style="display:grid;gap:14px;margin-top:20px;font-size:14.5px">
    <div class="row" style="gap:12px"><span class="chip" style="background:var(--pos-bg);color:var(--pos);padding:6px 8px">{ic('check',15,2.4)}</span><span>5 of 6 accounts match to the cent</span></div>
    <div class="row" style="gap:12px"><span class="chip" style="background:var(--warn-bg);color:var(--warn);padding:6px 8px">{ic('info',15,2.2)}</span><span>Car Loan: statement due, check scheduled</span></div>
    <div class="row" style="gap:12px;color:var(--ink3)"><span class="chip" style="background:var(--chip);padding:6px 8px">{ic('swap',15,2)}</span><span>Last bank sync today at 04:15</span></div></div>
   <div style="border-top:1px solid var(--line);margin-top:22px;padding-top:14px;font-size:13.5px;color:var(--ink3)">A difference becomes a warning, never a silent error.</div></div>
 </div></div>"""
    return page("Accounts", "Balances per group, with a check against the bank.", "Accounts", body, dark, extra_css=".top{margin-bottom:20px}")

# ───────────────────────── phone ─────────────────────────
PHONE_CSS = """
.pw{width:390px;height:844px;position:relative;overflow:hidden;background:var(--bg)}
.pw .in{padding:30px 22px 100px}
.pw h1{font-size:26px}
.pw .search{width:auto;flex:1;height:44px}
.pw .ib{width:44px;height:44px}
.pw .card{border-radius:24px;padding:20px}
.pw .bignum{font-size:52px}.pw .bignum .cur,.pw .bignum .cents{font-size:26px}
.tabbar{position:absolute;left:0;right:0;bottom:0;height:84px;background:var(--surface);border-top:1px solid var(--line);display:flex;justify-content:space-around;padding-top:10px}
.tabbar div{display:flex;flex-direction:column;align-items:center;gap:5px;font-size:11.5px;color:var(--ink3);font-weight:500}
.tabbar div.on{color:var(--ink);font-weight:650}
"""
def phone(dark):
    th = "dark" if dark else "light"
    tabs = [("dashboard", "Dashboard", True), ("bank", "Accounts", False), ("swap", "Transactions", False), ("wallet", "Budget", False), ("more", "More", False)]
    tb = "".join(f'<div class="{"on" if o else ""}">{ic(k,23)}{l}</div>' for k, l, o in tabs)
    inv, sav, chk = INVEST / ASSETS * 100, (SAV1 + SAV2) / ASSETS * 100, CHECKING / ASSETS * 100
    return (f'<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Fin OS phone</title><style>{CSS}{PHONE_CSS}html,body{{width:390px;height:844px}}</style></head><body class="{th}"><div class="pw"><div class="in">'
            f'<h1>Good morning, {USER}</h1><div class="sub">Sunday, October 4 · this is where your money stands</div>'
            f'<div class="row" style="gap:8px;margin:18px 0 16px"><div class="search">{ic("search",17)}Search</div><div class="ib">{ic("bell",18)}<i></i></div><div class="ib">{ic("eye",18)}</div><div class="ib">{ic("sun" if dark else "moon",18)}</div></div>'
            f'<div class="card"><div class="ct">On your accounts</div><div class="row" style="gap:8px;margin:12px 0 4px"><div class="pills"><span>1M</span><span class="on">3M</span><span>6M</span><span>1Y</span></div><div class="sq">{ic("filter",16)}</div></div>'
            f'<div class="bignum" style="margin-top:14px">{big(CASH)}</div><div style="margin-top:12px"><span class="delta">{ic("arrow",14,2)}+$1,746 since Jul 4</span></div>'
            f'<div style="margin:10px 0 0 -10px">{line_chart(330,190,dark,xl=("Jul","Aug","Sep","Oct"))}</div></div>'
            f'<div class="card" style="margin-top:16px"><div class="row" style="justify-content:space-between"><div class="ct">Net worth</div><div class="ct row" style="gap:4px">Accounts {ic("chev",14,2)}</div></div><div class="bignum" style="margin-top:14px">{big(NET)}</div>'
            f'<div class="cs" style="margin-top:10px">Assets minus debt, as of October 4, 2026.</div></div></div>'
            f'<div class="tabbar">{tb}</div></div></body></html>')

# ───────────────────────── banner & social ─────────────────────────
def banner():
    return f"""<!doctype html><html><head><meta charset="utf-8"><style>{CSS}
html,body{{width:1280px;height:440px;background:#100f0c}}
body{{color:#f5f1e8;position:relative;overflow:hidden;background:radial-gradient(900px 500px at 85% 20%,rgba(235,104,52,.12),transparent 60%),#100f0c}}
.grid{{position:absolute;inset:0;background-image:linear-gradient(rgba(255,246,228,.035) 1px,transparent 1px),linear-gradient(90deg,rgba(255,246,228,.035) 1px,transparent 1px);background-size:48px 48px}}
.l{{position:absolute;left:64px;top:44px;width:640px;z-index:3}}
.l h2{{font-size:50px;line-height:1.06;letter-spacing:-.04em;font-weight:650;margin-top:34px;white-space:nowrap}}
.l h2 em{{font-style:normal;color:#eb6834}}
.l p{{font-size:18px;line-height:1.5;color:#c9c3b6;margin-top:18px;max-width:540px}}
.pl{{display:flex;gap:10px;margin-top:26px}}.pl span{{border:1px solid rgba(255,246,228,.16);background:rgba(255,246,228,.05);border-radius:99px;padding:9px 18px;font-size:15px;font-weight:550;color:#e8e2d4}}
.shot{{position:absolute;left:690px;top:50px;width:900px;height:562px;border-radius:22px;overflow:hidden;box-shadow:0 0 0 1px rgba(255,246,228,.14),0 30px 80px rgba(0,0,0,.6);transform:perspective(1800px) rotateY(-9deg) rotateX(3deg);transform-origin:left center}}
.shot img{{width:100%;display:block}}
.fade{{position:absolute;inset:0;background:linear-gradient(90deg,#100f0c 0,transparent 8%,transparent 92%,#100f0c 100%),linear-gradient(0deg,#100f0c 0,transparent 25%)}}
</style></head><body><div class="grid"></div>
<div class="l"><div class="row" style="gap:16px">{logo(68,True)}<span style="font-size:42px;font-weight:620;letter-spacing:-.03em">Fin OS</span></div>
<h2>Personal finances,<br>accurate down to <em>the cent.</em></h2>
<p>Bank sync, smart categorization and a daily reconciliation that checks every number.</p>
<div class="pl"><span>Bank sync 4× a day</span><span>Daily reconciliation</span><span>Fully private</span></div></div>
<div class="shot"><img src="../../_tmp/dashboard-dark.png"></div><div class="fade"></div></body></html>"""

def social():
    return f"""<!doctype html><html><head><meta charset="utf-8"><style>{CSS}
html,body{{width:1280px;height:640px;background:#f4f2ec}}
body{{position:relative;overflow:hidden;background:radial-gradient(900px 600px at 90% 0%,rgba(235,104,52,.14),transparent 60%),#f4f2ec}}
.l{{position:absolute;left:72px;top:72px;width:520px}}
.l h2{{font-size:62px;line-height:1.03;letter-spacing:-.045em;font-weight:650;margin-top:56px}}.l h2 em{{font-style:normal;color:#eb6834}}
.l p{{font-size:21px;line-height:1.45;color:#4d483f;margin-top:24px}}
.s1{{position:absolute;left:640px;top:70px;width:760px;height:475px;border-radius:20px;overflow:hidden;box-shadow:0 0 0 1px rgba(30,24,12,.1),0 30px 70px rgba(30,24,12,.25)}}
.s1 img{{width:100%;display:block}}
.s2{{position:absolute;left:810px;top:230px;width:760px;height:475px;border-radius:20px;overflow:hidden;box-shadow:0 0 0 1px rgba(255,246,228,.12),0 30px 70px rgba(0,0,0,.45)}}
.s2 img{{width:100%;display:block}}
.foot{{position:absolute;left:72px;bottom:56px;font-size:16px;color:#6f695f;font-weight:550}}
</style></head><body>
<div class="l"><div class="row" style="gap:14px"><img src="../brand/icon-512.png" width="60" height="60" style="border-radius:16px"><span style="font-size:38px;font-weight:620;letter-spacing:-.03em">Fin OS</span></div>
<h2>Accurate<br>down to <em>the cent.</em></h2><p>Self-hosted personal finance with a daily reconciliation.</p></div>
<div class="s1"><img src="../../_tmp/dashboard-light.png"></div><div class="s2"><img src="../../_tmp/dashboard-dark.png"></div>
<div class="foot">Illustrative mockup · fictional demo data</div></body></html>"""

# ───────────────────────── render ─────────────────────────
def write(name, content):
    p = os.path.join(HTML, name + ".html")
    open(p, "w").write(content)
    return p

def render(name, w, h, scale, outpath):
    p = os.path.join(HTML, name + ".html")
    subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=%s" % scale,
                    f"--window-size={w},{h}", "--virtual-time-budget=4000", "--allow-file-access-from-files", f"--screenshot={outpath}", "file://" + p],
                   check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

if __name__ == "__main__":
    tmp = os.path.join(OUTDIR, "_tmp"); os.makedirs(tmp, exist_ok=True)
    pages = {"dashboard-light": dashboard(False), "dashboard-dark": dashboard(True), "transactions": transactions(False), "calendar": calendar(True),
             "cash-flow": cashflow(False), "recurring": recurring(True), "budget": budget(False), "accounts": accounts(False)}
    for n, c in pages.items():
        write(n, c); render(n, 1440, 900, 2, os.path.join(OUTDIR, n + ".png"))
    for n in ("dashboard-light", "dashboard-dark"):
        subprocess.run(["cp", os.path.join(OUTDIR, n + ".png"), os.path.join(tmp, n + ".png")])
    write("phone-light", phone(False)); render("phone-light", 390, 844, 2, os.path.join(OUTDIR, "phone-light.png"))
    write("phone-dark", phone(True)); render("phone-dark", 390, 844, 2, os.path.join(OUTDIR, "phone-dark.png"))
    write("banner", banner()); render("banner", 1280, 440, 2, os.path.join(OUTDIR, "banner.png"))
    write("social-preview", social()); render("social-preview", 1280, 640, 1, os.path.join(OUTDIR, "social-preview.png"))
    print("done")
