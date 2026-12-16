"""Generate both README images with python3 scripts/demo.py (standard library)."""
from collections import defaultdict
from math import exp, sqrt
from pathlib import Path
from typing import NamedTuple
from xml.sax.saxutils import escape

ROOT = Path(__file__).resolve().parents[1]
# OpenCode 2.5.1 session. Keep terminal coordinates even when cropping the top.
COLS, ROWS, CROP = 70, 20, 3
CW, CH = 12, 24
DURATION = 21000
TOKENS = "base ink muted raised high dialog band focus detail blue plan warning".split()
COLORS = {
    "dark":  "080808 ffffff 808080 141414 202020 141414 202020 23344b 93a2b7 7699fe ecb081 f5a742",
    "light": "ffffff 101010 808080 f2f2f2 eeeeee fafafa f2f2f2 d3ddf8 6e7380 6c8ffe c4713a d68c27",
}
# v2/opencode.json categorical hues, in context-view.ts shade search order.
HUES = {
    "dark": ["426097 7699fe 6d7a8d 93a2b7 f1f4ff 23344b", "685588 a383e2 7d7492 af9eba f7f2ff 3b3347",
             "499049 9ee77a 8f9c8f c5cfc5 f1f1f1 2c422c", "896b50 ecb081 807770 b09c8d f6f0eb 42372c",
             "90494a ef6c6c 90706f b09492 fff2f2 4a2e2e"],
    "light": ["b9c9f5 6c8ffe 9ba1b2 6e7380 1b1f2e d3ddf8", "cdbee7 9d78df a29dae 74707c 231b2e e8e0f8",
              "b8eab8 62ec62 99b099 6d7e6d 1b2e1b dafbda", "e8c7ad c4713a afa49d 7d7670 2e241b f0dcce",
              "eab8b8 ec6262 b09999 7e6d6d 2e1b1b fbdada"],
}


def palette(mode):
    def mix(a, b, t):
        return tuple(x + (y-x)*t for x, y in zip(a, b))

    def gray(rgb):
        return (sum(x*w for x, w in zip(rgb, (.299, .587, .114))),)*3

    colors = dict(zip(TOKENS, map(bytes.fromhex, COLORS[mode].split())))
    bg, ink = colors["raised"], colors["ink"]
    other = gray(mix(bg, ink, .48))
    chosen = []
    for hue in HUES[mode]:
        best = -1
        for shade in map(bytes.fromhex, hue.split()):
            distance = min(sum((x-y)**2 for x, y in zip(shade, c)) for c in [bg, other, *chosen])
            if distance > best:
                best, pick = distance, shade
            if distance >= (.25*255)**2:
                break
        chosen.append(mix(pick, gray(pick), .2))
    accent = bytes.fromhex(HUES[mode][0].split()[0])
    colors.update(accent=accent, track=mix(bg, ink, .18), usage=mix(accent, ink, .45),
                  heading=mix(colors["muted"], ink, .25))
    colors.update({f"cat{i}": c for i, c in enumerate([*chosen, other])})
    return "".join(f".{k}{{fill:#{bytes(map(round, v)).hex()}}}" for k, v in colors.items())


def rect(x, y, w, h, color):
    return f'<rect x="{x*CW:g}" y="{y*CH:g}" width="{w*CW:g}" height="{h*CH:g}" class="{color}"/>'


def label(x, y, text, color="ink", bold=False):
    weight = ' font-weight="bold"' if bold else ""
    return (f'<text x="{x*CW}" y="{y*CH+19}" class="{color}"{weight} '
            f'textLength="{len(text)*CW}" lengthAdjust="spacingAndGlyphs">{escape(text)}</text>')


COUNTS = dict(zip(("Messages", "System Tools", "System Prompt", "Skills", "MCP Tools", "Other"),
                  (32000, 10000, 8000, 6000, 4000, 2000)))
USED, LIMIT = sum(COUNTS.values()), 200000
STATUS = f"{USED/1000:.1f}K ({USED/LIMIT:.0%}) · $1.28"
FOOT = ROWS-2
EDGE = COLS-2-len(STATUS)+STATUS.index("%")+1
LINE = FOOT-2
FIRST, SECOND = "GPT-6.2 Sol", "GPT-6.3 Astra"
LEVELS = ["Default", "low", "medium", "high"]
RECENT = [(FIRST, "OpenAI"), (SECOND, "OpenAI"), ("DeepSeek V4.1 Flash 1214", "DeepSeek"),
          ("Kimi K3.1 Pro", "Moonshot AI"), ("MiniMax-M4", "MiniMax")]
DX = (COLS-60)//2
DY = ROWS//4


class Click(NamedTuple):
    down: int
    x: int
    y: int
    travel: int
    button: str = "left"
    hold: int = 90
    settle: int = 150

    @property
    def up(self):
        return self.down+self.hold


# Each interaction drives the cursor, press feedback, hit testing and UI changes.
context = Click(810, EDGE-2, FOOT, 470)
model = Click(4120, 15, LINE, 710, hold=110)
choose = Click(6240, DX+26, DY+5, 520, settle=680)
level = Click(7370, 37, LINE, 580)
raise_level = Click(9380, DX+8, DY+6, 610, settle=630)
agent = Click(10420, 7, LINE, 470)
agents = Click(11680, 7, LINE, 0, "right")
build = Click(12920, 15, LINE+1, 380, settle=390)
models = Click(13620, 16, LINE, 230, "right")
recent = Click(15560, 39, ROWS-4, 520, settle=640)
levels = Click(16510, 35, LINE, 450, "right")
spot = Click(17900, 39, 10, 500)
ring = Click(18630, 46, 9, 370, "right")
burst = [Click(19290+i*180, 40+i*3, 10, 110, b, 50, 20)
         for i, b in enumerate(("left", "right", "left"))]
CLICKS = [context, model, choose, level, raise_level, agent, agents, build, models,
          recent, levels, spot, ring, *burst]
HOME = (45, 12)


def trajectory():
    path = {0: HOME}
    for c in CLICKS:
        arrival = c.down-c.settle
        start = arrival-c.travel
        assert start >= max(path)
        path[start] = path[max(path)]
        path[arrival] = path[c.up] = (c.x, c.y)
    path[20500] = path[DURATION] = HOME
    return path


PATH = trajectory()


def hover_rows(start, end, x, y, width, height):
    # Same smoothstep as the SVG cubic-bezier with linear time control points.
    previous = None
    for t in range(start, end, 8):
        a = max(k for k in PATH if k <= t)
        b = min(k for k in PATH if k > t)
        u = (t-a)/(b-a)
        px, py = (int(p+.5+(q-p)*u*u*(3-2*u)) for p, q in zip(PATH[a], PATH[b]))
        row = py if x <= px < x+width and y <= py < y+height else None
        if row != previous:
            yield t, row
            previous = row


def pct(t):
    return f"{100*t/DURATION:.7g}%"


class Animation:
    def __init__(self):
        self.rules = {}

    def group(self, body, frames, easing="steps(1,end)", static=""):
        keys = "".join(f"{pct(t)}{{{v}}}" for t, v in sorted(frames.items()))
        key = (keys, easing)
        name = self.rules.setdefault(key, f"a{len(self.rules)}")
        return f'<g class="{name}" {static}>{body}</g>\n'

    def show(self, start, end, body):
        return self.group(body, {0: "opacity:0", start: "opacity:1", end: "opacity:0"},
                          static=f'opacity="{int(start == 0)}"')

    def css(self):
        return "".join(f".{name}{{animation:{name} {DURATION}ms {ease} infinite}}@keyframes {name}{{{keys}}}"
                       for (keys, ease), name in self.rules.items())


def pointer(anim):
    frames = {t: f"transform:translate({CW*x+6}px,{CH*y+12}px)" for t, (x, y) in PATH.items()}
    scale = {0: "transform:scale(1)"}
    for c in CLICKS:
        scale[c.down] = "transform:scale(.88)"
        scale[c.up] = scale[0]
    arrow = ('<path d="M0 0V23L6 17L11 27L15 25L10 15H19Z" fill="white" '
             'stroke="#111" stroke-width="1.8" stroke-linejoin="round"/>')
    return '<g class="motion">'+anim.group(anim.group(arrow, scale), frames,
                                            "cubic-bezier(.333333,0,.666667,1)")+'</g>'


# Sample src/ui/click-glow.ts at 60 Hz. Group cells at equal squared
# distance. Source-over inside ONE 25% opacity group gives a+b*(1-a).
def weight(d, frame, ring):
    t = frame / 30
    radius = 5 - 3 * (1-t)**3
    if d > radius**2 or (ring and not d):
        return 0
    exponent = -16*(sqrt(d)/radius-.6)**2 if ring else -3*d/radius**2
    return (1-t*t*(3-2*t)) * exp(exponent)


def glow():
    cells = defaultdict(str)
    for y in range(-2, 3):
        for x in range(-4, 5):
            d = x*x + (CH//CW*y)**2
            if d < 25:
                cells[d] += f"M{x*CW} {y*CH}h{CW}v{CH}h-{CW}Z"
    styles = [f".pulse use{{opacity:0;animation:{DURATION}ms steps(1,end) var(--delay) infinite}}"]
    paths = []
    for d, path in cells.items():
        paths.append(f'<path id="d{d}" d="{path}"/>')
        for button in ("left", "right"):
            name = button + str(d)
            frames = []
            previous = 0
            for i in range(31):
                alpha = round(weight(d, i, button == "right"), 4)
                if alpha != previous:
                    frames.append(f"{pct(i*500/30)}{{opacity:{alpha}}}")
                    previous = alpha
            if frames:
                styles.append(f".pulse .{name}{{animation-name:{name}}}@keyframes {name}{{{''.join(frames)}}}")
    result = [f'<style>{"".join(styles)}</style><defs>{"".join(paths)}</defs><g class="ink pulse motion" opacity=".25">']
    for c in CLICKS:
        t, button, x, y = c.down, c.button, c.x, c.y
        result.append(f'<g transform="translate({CW*x} {CH*y})" style="--delay:{t}ms">')
        for d in cells:
            if d or button == "left":
                result.append(f'<use class="{button}{d}" href="#d{d}"/>')
        result.append('</g>')
    return "".join(result) + '</g>\n'


def segments(width):
    quotas = [divmod(n*width, USED) for n in COUNTS.values()]
    sizes = [q for q, _ in quotas]
    for i in sorted(range(len(sizes)), key=lambda i: -quotas[i][1])[:width-sum(sizes)]:
        sizes[i] += 1
    return sizes


def details(anim):
    capacity, usage = f"{USED:,} / {LIMIT:,}", f"{USED/LIMIT:.1%}"
    rows = [(name, f"{n:,}", f"{n/USED:.1%}") for name, n in COUNTS.items()]
    names, counts, shares = (max(map(len, col)) for col in zip(*rows))
    width = max(len(capacity)+len(usage)+6, 2+names+counts+shares+5)
    height = len(rows)+7
    x, y = EDGE-width-2, FOOT-1-height
    right = x+width
    used = int(width*USED/LIMIT+.5)
    parts = [rect(x-2, y, width+4, height, "raised"),
             label(x, y+1, capacity), label(right-len(usage), y+1, usage, "usage"),
             rect(x, y+2, width, 1, "track"), rect(x, y+2, used, 1, "accent"),
             label(x, y+4, "Breakdown", "heading"), label(right-9, y+4, "Estimated", "muted")]
    pos = x
    for i, ((name, count, share), size) in enumerate(zip(rows, segments(width))):
        line = y+6+i
        color = f"cat{i}"
        parts.extend([rect(pos, y+5, size, 1, color), rect(x+.16, line+.33, .68, .34, color),
                      label(x+2, line, name), label(right-shares-2-len(count), line, count),
                      label(right-len(share), line, share, "muted")])
        pos += size
    assert pos == right and x >= 2 and y >= CROP
    # context-view.ts enters on release, exits on the next outside press.
    a, b = context.up, model.down
    opacity = {0: "opacity:0", a-1: "opacity:0", b+100: "opacity:0", DURATION: "opacity:0"}
    for i in range(11):
        opacity[a+15*i] = f"opacity:{1-.8*(1-i/10)**2:.3f}"
        opacity[b+10*i] = f"opacity:{(1-i/10)**2:.3f}"
    shift = f"transform:translateY({CH}px)"
    return anim.group(anim.group("".join(parts), {0: shift, a+53: "transform:none", b+50: shift}),
                      opacity, "linear")


def prompt(agent_name, name, variant):
    color = "plan" if agent_name == "Plan" else "blue"
    x = 5+len(agent_name)+3
    provider = x+len(name)+1
    return (rect(2.35, LINE-3, .3, 4.5, color)+label(5, LINE, agent_name, color)
            + label(x-2, LINE, "·", "muted")+label(x, LINE, name)
            + label(provider, LINE, "OpenAI ·", "muted")+label(provider+9, LINE, variant, "warning", True))


def session(anim):
    draft = "Review the tests"
    body = (rect(0, CROP, COLS, ROWS-CROP, "base")
            + rect(2.35, 4, .3, 3, "blue")+rect(3, 4, COLS-5, 3, "raised")
            + label(5, 5, "Test the parser.")
            + label(5, 8, "Added 6 new tests.")
            + label(5, 9, "All 42 tests pass.")
            + label(5, 11, "Build", "blue")+label(11, 11, "· "+FIRST+" · 12s", "muted")
            + rect(3, LINE-3, COLS-5, 4.5, "high")+label(5, LINE-2, draft)
            + label(2, FOOT, "~/opencode-clickable", "muted")+label(COLS-2-len(STATUS), FOOT, STATUS, "muted"))
    # Agent-specific model and variant selections survive switching away and back.
    states = [(0, "Build", FIRST, "low"), (choose.up, "Build", SECOND, "low"),
              (raise_level.up, "Build", SECOND, "high"), (agent.up, "Plan", FIRST, "low"),
              (build.up, "Build", SECOND, "high"), (recent.up, "Build", FIRST, "low")]
    for (start, *state), end in zip(states, [s[0] for s in states[1:]]+[DURATION]):
        body += anim.show(start, end, prompt(*state))
    caret = rect(5+len(draft), LINE-2, 1, 1, "ink")
    for a, b in [(0, model.up), (choose.up, level.up), (raise_level.up, DURATION)]:
        body += anim.show(a, b, caret)
    return body


def picker(anim, opening, selection):
    models_view = opening == model
    x, y = DX, DY
    start, end = opening.up, selection.up
    first = y+(4 if models_view else 3)
    current = first if models_view else first+1
    items = RECENT if models_view else [(s, "") for s in LEVELS]
    body = (f'<rect width="100%" height="100%" y="{CROP*CH}" opacity=".588"/>'
            + rect(x, y, 60, 13 if models_view else 8, "dialog")+label(x+53, y+1, "esc", "muted")
            + rect(x+2.25, current+.37, .5, .25, "blue"))
    if models_view:
        body += (label(x+4, y+1, "Search models", "muted")+rect(x+4, y+1, .12, 1, "ink")
                 + label(x+4, y+3, "Recent", "muted", True)+rect(x, y+10, 60, 3, "band")
                 + label(x+4, y+11, "connect integration")+label(x+24, y+11, "ctrl+a", "muted")
                 + label(x+41, y+11, "favorite")+label(x+50, y+11, "ctrl+f", "muted"))
    else:
        body += label(x+4, y+1, "Select variant")
    changes = [(start, current)]
    for t, row in hover_rows(start, end, x, first, 60, len(items)):
        if row is not None and row != changes[-1][1]:
            changes.append((t, row))
    assert changes[-1][1] == selection.y
    for (a, row), (b, _) in zip(changes, changes[1:]+[(end, None)]):
        highlight = rect(x+1, row, 59, 1, "focus")+rect(x+.35, row, .3, 1, "blue")
        if row == current:
            highlight += rect(x+2.25, current+.37, .5, .25, "blue")
        body += anim.show(a, b, highlight)
    for row, (name, provider) in enumerate(items, first):
        body += label(x+4, row, name)
        if provider:
            for (a, active), (b, _) in zip(changes, changes[1:]+[(end, None)]):
                color = "detail" if active == row else "muted"
                body += anim.show(a, b, label(x+5+len(name), row, provider, color))
    return anim.show(start, end, body)


def menu(anim, opening, end, rows):
    w = max(20, max(map(len, rows))+2)
    x, y = min(opening.x, COLS-w), min(opening.y+1, ROWS-len(rows))
    body = rect(x, y, w, len(rows), "raised")
    changes = list(hover_rows(opening.up, end, x, y, w, len(rows)))
    for (a, row), (b, _) in zip(changes, changes[1:]+[(end, None)]):
        if row is not None and rows[row-y] != "Recent models":
            body += anim.show(a, b, rect(x, row, w, 1, "high"))
    for i, title in enumerate(rows):
        body += label(x+1, y+i, title, "muted" if title == "Recent models" else "ink")
    return anim.show(opening.up, end, body)


def demo(mode):
    anim = Animation()
    recent_rows = ["Switch model", "Copy model ID", "Recent models"]
    for name, provider in [RECENT[1], RECENT[0], *RECENT[2:]]:
        recent_rows.append(("✓ " if name == SECOND else "")+name+" · "+provider.lower().replace(" ", ""))
    body = (session(anim)+details(anim)+picker(anim, model, choose)+picker(anim, level, raise_level)
            + menu(anim, agents, build.up, ["build", "✓ plan"])
            + menu(anim, models, recent.up, recent_rows)
            + menu(anim, levels, spot.down, ["Default", "✓ low", "medium", "high", "xhigh", "max"])
            + glow()+pointer(anim))
    w, h = COLS*CW, (ROWS-CROP)*CH
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 {CROP*CH} {w} {h}">\n'
            '<style>text{font:20px Menlo,Consolas,"Liberation Mono",monospace;font-variant-ligatures:none}'
            f'text[font-weight]{{font-weight:bold}}{palette(mode)}{anim.css()}'
            '@media(prefers-reduced-motion:reduce){g{animation:none!important}.motion{display:none}}</style>\n'
            +body+'</svg>\n')


if __name__ == "__main__":
    (ROOT / "assets").mkdir(exist_ok=True)
    for theme in COLORS:
        (ROOT / "assets" / f"demo-{theme}.svg").write_text(demo(theme), encoding="utf-8")
