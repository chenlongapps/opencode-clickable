"""Run python3 scripts/demo.py to rebuild both README demos. Standard library only."""
from collections import defaultdict
from math import exp, sqrt
from pathlib import Path

# OpenCode 2.5.1, 76 x 20 session, cropped above the dialogs. One cell is 12 x 24.
ROOT = Path(__file__).resolve().parents[1]
DURATION = 16000
COLORS = {
    # v2/opencode.json, including the dialog's scoped background overrides
    "dark":  "080808 ffffff 808080 141414 202020 141414 202020 23344b 93a2b7 7699fe ecb081 f5a742",
    "light": "ffffff 101010 808080 f2f2f2 eeeeee fafafa f2f2f2 d3ddf8 6e7380 6c8ffe c4713a d68c27",
}
TOKENS = "base ink muted raised high dialog band focus detail blue plan warning".split()


def rect(x, y, w, h, color):
    return f'<rect x="{x*12:g}" y="{y*24:g}" width="{w*12:g}" height="{h*24:g}" class="{color}"/>'


def label(x, y, text, color="ink", bold=False):
    weight = ' font-weight="bold"' if bold else ""
    return (f'<text x="{x*12}" y="{y*24+19}" class="{color}"{weight} '
            f'textLength="{len(text)*12}" lengthAdjust="spacingAndGlyphs">{text}</text>')


def timeline(frames, transform=False, smooth=False):
    frames = dict(sorted(frames.items()))
    frames[DURATION] = frames[0]
    times = ";".join(f"{t/DURATION:g}" for t in frames)
    values = ";".join(map(str, frames.values()))
    tag = 'animateTransform attributeName="transform" type="translate"' if transform else 'animate attributeName="opacity"'
    mode = 'calcMode="discrete"'
    if smooth:
        curves = ";".join([".35 0 .25 1"] * (len(frames)-1))
        mode = f'calcMode="spline" keySplines="{curves}"'
    return (f'<{tag} dur="{DURATION}ms" repeatCount="indefinite" {mode} '
            f'keyTimes="{times}" values="{values}"/>')


def during(start, end, content):
    return f'<g opacity="0">{timeline({0: 0, start: 1, end: 0})}{content}</g>\n'


# Arrival, column, row, optional press time and button. The pointer stays put
# through release. Both the pointer tip and the glow use the same cell.
moves = [
    (0, 41, 10), (400, 41, 10),
    (990, 16, 16, 1100, "left"), (1950, 17, 10, 2380, "left"),
    (3180, 37, 16, 3310, "left"), (4200, 15, 11, 4660, "left"),
    (5480, 7, 16, 5620, "left"), (6540, 7, 16, 6650, "left"),
    (7330, 16, 16, 7450, "right"), (8000, 25, 16),
    (8290, 25, 16), (8820, 23, 19, 9100, "left"),
    (9800, 35, 16, 9930, "right"), (10500, 39, 17),
    (10800, 39, 17), (11200, 28, 14, 11260, "left"),
    (11850, 7, 16, 11940, "right"), (12470, 15, 18, 12800, "left"),
    (13450, 7, 16, 13550, "left"),
    (14200, 34, 10, 14300, "left"), (14520, 37, 10, 14550, "right"),
    (14780, 40, 10, 14800, "left"), (15450, 41, 10),
]


def pointer():
    frames = {}
    for t, x, y, *press in moves:
        frames[t] = f"{12*x+6} {24*y+12}"
        if press:
            frames[press[0]+(90 if t < 14000 else 35)] = frames[t]
    return ('<g>' + timeline(frames, True, True) +
            '<path d="M0 0V23L6 17L11 27L15 25L10 15H19Z" fill="white" '
            'stroke="#111" stroke-width="1.8" stroke-linejoin="round"/></g>')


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
            d = x*x + 4*y*y
            if d < 25:
                cells[d] += f"M{x*12} {y*24}h12v24h-12Z"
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
                    frames.append(f"{i*50000/(30*DURATION):.5g}%{{opacity:{alpha}}}")
                    previous = alpha
            if frames:
                styles.append(f".pulse .{name}{{animation-name:{name}}}@keyframes {name}{{{''.join(frames)}}}")
    result = [f'<style>{"".join(styles)}</style><defs>{"".join(paths)}</defs><g class="ink pulse" opacity=".25">']
    for _, x, y, *press in moves:
        if not press:
            continue
        t, button = press
        result.append(f'<g transform="translate({12*x} {24*y})" style="--delay:{t}ms">')
        for d in cells:
            if d or button == "left":
                result.append(f'<use class="{button}{d}" href="#d{d}"/>')
        result.append('</g>')
    return "".join(result) + '</g>\n'


def build(mode):
    styles = "".join(f".{key}{{fill:#{value}}}" for key, value in zip(TOKENS, COLORS[mode].split()))
    bg, fg, cuts = [], [], []
    shade = timeline({0: 1, 1190: .412, 2470: 1, 3400: .412, 4750: 1})
    bg.append(rect(0, 4, 76, 16, "base") + rect(3, 13, 71, 4.5, "high"))
    fg.extend([label(5, 14, "Review the latest changes"), during(0, 1190, rect(30, 14, 1, 1, "ink")),
               during(2470, 3400, rect(30, 14, 1, 1, "ink")), during(4750, DURATION, rect(30, 14, 1, 1, "ink")),
               label(2, 18, "~/opencode-clickable", "muted"), label(41, 18, "shift+tab"),
               label(51, 18, "agents", "muted"), label(59, 18, "ctrl+p"), label(66, 18, "commands", "muted")])

    # The two agents remember their own model and variant.
    def prompt(agent, model, variant):
        plan = agent == "Plan"
        color = "plan" if plan else "blue"
        model_x = 12 if plan else 13
        provider_x = model_x + len(model) + 1
        return (rect(2.35, 13, .3, 4.5, color) + label(5, 16, agent, color)
                + label(model_x-2, 16, "·", "muted") + label(model_x, 16, model)
                + label(provider_x, 16, "OpenAI ·", "muted") + label(provider_x+9, 16, variant, "warning", True))

    states = {
        "initial": prompt("Build", "GPT-6.2 Sol", "low"),
        "alt": prompt("Build", "GPT-6.3 Astra", "high"),
        "plan": prompt("Plan", "GPT-6.2 Sol", "low"),
    }
    definitions = "".join(f'<g id="{name}">{state}</g>' for name, state in states.items())
    initial, alt, plan = (f'<use href="#{name}"/>' for name in states)
    fg.extend([during(0, 2470, initial), during(2470, 4750, prompt("Build", "GPT-6.3 Astra", "low")),
               during(4750, 5710, alt), during(5710, 6740, plan), during(6740, 9190, alt),
               during(9190, 12890, initial), during(12890, 13640, plan), during(13640, DURATION, initial)])
    background = f'<rect width="100%" height="100%" y="96"/><g>{shade}{"".join(bg)}</g>'
    prompt_text = f'<g mask="url(#visible)">{shade}{"".join(fg)}</g>'
    bg, fg = [], []

    def overlay(start, end, x, y, w, h, color, back, front):
        cuts.append(during(start, end, rect(x, y, w, h, "cut")))
        bg.append(during(start, end, rect(x, y, w, h, color) + back))
        fg.append(during(start, end, front))

    for model, start, hover, end in [(True, 1190, 1703, 2470), (False, 3400, 3919, 4750)]:
        target = 10 if model else 11
        back = during(start, hover, rect(9, 9, 59, 1, "focus")) + during(hover, end, rect(9, target, 59, 1, "focus"))
        front = (label(61, 6, "esc", "muted") + rect(10.25, 9.37, .5, .25, "blue")
                 + during(start, hover, rect(8.35, 9, .3, 1, "blue"))
                 + during(hover, end, rect(8.35, target, .3, 1, "blue")))
        if model:
            cuts.append(during(start, end, rect(0, 13, 76, 5, "cut")))
            back += rect(8, 15, 60, 3, "band")
            front += (label(12, 6, "Search models", "muted") + rect(12, 6, .12, 1, "ink") + label(12, 8, "Recent", "muted", True)
                      + label(12, 16, "connect integration") + label(32, 16, "ctrl+a", "muted")
                      + label(49, 16, "favorite") + label(58, 16, "ctrl+f", "muted"))
            recent = {9: ("GPT-6.2 Sol", "OpenAI"), 10: ("GPT-6.3 Astra", "OpenAI"),
                      11: ("DeepSeek V4.1 Flash 1214", "DeepSeek"), 12: ("Kimi K3.1 Pro", "Moonshot AI"),
                      13: ("MiniMax-M4", "MiniMax")}
            for y, (name, provider) in recent.items():
                front += label(12, y, name)
                x = 13 + len(name)
                if y in (9, 10):
                    front += during(start, hover, label(x, y, provider, "detail" if y == 9 else "muted"))
                    front += during(hover, end, label(x, y, provider, "detail" if y == 10 else "muted"))
                else:
                    front += label(x, y, provider, "muted")
        else:
            front += label(12, 6, "Select variant")
            front += "".join(label(12, i, s) for i, s in enumerate(["Default", "low", "medium", "high"], 8))
        overlay(start, end, 8, 5, 60, 13 if model else 8, "dialog", back, front)

    # menu-view.ts clamps the menu to the last terminal row.
    def menu(start, end, x, rows, hovers):
        top = min(17, 20-len(rows))
        w = max(20, max(map(len, rows))+2)
        back = "".join(during(a, b, rect(x, y, w, 1, "high")) for a, b, y in hovers)
        front = "".join(label(x+1, top+i, s, "muted" if s == "Recent models" else "ink")
                        for i, s in enumerate(rows))
        overlay(start, end, x, top, w, len(rows), "raised", back, front)

    menu(7540, 9190, 16, ["Switch model", "Copy model ID", "Recent models", "✓ GPT-6.3 Astra · openai",
                          "DeepSeek V4.1 Flash 1214 · deepseek", "Kimi K3.1 Pro · moonshotai",
                          "MiniMax-M4 · minimax", "GPT-6.2 Sol · openai"],
         [(7560, 8398, 16), (8476, 8590, 18), (8590, 9190, 19)])
    menu(10020, 11260, 31, ["Default", "✓ low", "medium", "high", "xhigh", "max"],
         [(10040, 10188, 16), (10188, 10882, 17), (10882, 10940, 16), (10940, 11020, 15)])
    menu(12030, 12890, 7, ["✓ build", "plan"], [(12138, 12247, 17), (12247, 12890, 18)])

    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="912" height="384" viewBox="0 96 912 384">\n'
            '<style>text{font:20px Menlo,Consolas,"Liberation Mono",monospace;font-variant-ligatures:none}'
            f'text[font-weight]{{font-weight:bold}}{styles}</style>\n'
            f'<defs>{definitions}</defs><mask id="visible"><rect width="912" y="96" height="384" fill="white"/>{"".join(cuts)}</mask>\n'
            + background + "".join(bg) + glow() + prompt_text + "".join(fg) + pointer() + '</svg>\n')


if __name__ == "__main__":
    (ROOT / "assets").mkdir(exist_ok=True)
    for theme in COLORS:
        (ROOT / "assets" / f"demo-{theme}.svg").write_text(build(theme), encoding="utf-8")
