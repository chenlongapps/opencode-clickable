"""Exercise the installed tarball via terminal input. Requires pyte and OpenCode 2."""
import errno
import fcntl
import json
import os
from pathlib import Path
import platform as platform_info
import pty
import select
import shutil
import signal
import struct
import subprocess
import sys
import tempfile
import termios
import time
import threading
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pyte

binary = shutil.which(os.environ.get("OPENCODE_BIN", "opencode"))
archive = Path(sys.argv[1]).resolve()
version = subprocess.check_output([binary, "--version"], text=True).strip()
print(version, flush=True)
new_footer = tuple(int(part) for part in version.rsplit(" ", 1)[-1].lstrip("v").split(".")[:2]) >= (2, 6)
model = "模型 Fixture Model With A Long Unicode Name"
provider = {
    "npm": "@ai-sdk/openai-compatible", "name": "Fixture Provider",
    "options": {"baseURL": "http://127.0.0.1:9/v1", "apiKey": "fixture"},
    "models": {"second": {"name": "Other fixture", "limit": {"context": 8000, "output": 512}}, "fixture": {
        "name": model, "limit": {"context": 8000, "output": 512},
        "variants": {v: {"reasoningEffort": v} for v in ("low", "high")},
    }},
}


stream_finish = threading.Event()


def exercise(work, session, glow_disabled=False, tag="", solo=False):
    started = time.monotonic()
    recent = []
    env = {"PATH": os.environ["PATH"], "TERM": "xterm-256color", "COLORTERM": "truecolor", "LANG": "C.UTF-8",
           "OPENCODE_DISABLE_AUTOUPDATE": "true", "OPENCODE_DISABLE_MODELS_FETCH": "true"}
    for name in ("HOME", "XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_STATE_HOME", "XDG_CACHE_HOME", "TMPDIR"):
        (work / name).mkdir()
        env[name] = str(work / name)
    if glow_disabled:
        env["OPENCODE_CLICKABLE_GLOW"] = "0"
    config = work / "opencode.json"
    config.write_text(json.dumps({"model": "test-local/fixture", "enabled_providers": ["test-local"],
                                  "agent": {"reviewer": {"mode": "primary", "description": "Custom reviewer"}},
                                  "provider": {"test-local": provider}}))
    cli = work / "XDG_CONFIG_HOME/opencode/cli.json"
    cli.parent.mkdir()
    env.update(OPENCODE_CONFIG=str(config), OPENCODE_CLI_CONFIG=str(cli))
    local = work / ".opencode/local"
    subprocess.run(["npm", "install", "--prefix", str(local), "--offline", "--ignore-scripts", "--no-fund", "--no-audit", str(archive)],
                   cwd=work, env=env, check=True)
    shutil.copytree(Path(__file__).parent / "peer", local / "peer")
    plugins = work / ".opencode/plugins"
    plugins.mkdir(parents=True)
    if not solo:
        (plugins / "a-peer").symlink_to("../local/peer")
    (plugins / "opencode-clickable").symlink_to("../local/node_modules/opencode-clickable")
    usage = os.environ.get("TOKEN_USAGE_DIR")
    if usage and session and not solo:
        (plugins / "token-usage").symlink_to(Path(usage).resolve())
    theme = {"mode": "light" if session else "dark"}
    if session and os.environ.get("CLICKABLE_TEST_THEME"):
        themes = cli.parent / "themes"
        themes.mkdir()
        shutil.copyfile(os.environ["CLICKABLE_TEST_THEME"], themes / "fixture.json")
        theme = {"mode": "dark", "name": "fixture"}
    cli.write_text(json.dumps({"mouse": True, "animations": False, "tabs": {"mode": "on"},
                               "theme": theme}))
    args = [binary, "--standalone", str(work)]
    if session:
        result = subprocess.check_output([binary, "api", "--standalone", "session.create", "--data",
                                          '{"title":"Fixture session"}'], cwd=work, env=env, timeout=30)
        other = subprocess.check_output([binary, "api", "--standalone", "session.create", "--data",
                                         '{"title":"Second session"}'], cwd=work, env=env, timeout=30)
        env["SECOND_SESSION"] = json.loads(other)["data"]["id"]
        env["FIRST_SESSION"] = json.loads(result)["data"]["id"]
        args.extend(["--session", env["FIRST_SESSION"]])
    screen = pyte.Screen(120, 40)
    stream = pyte.ByteStream(screen)
    pid, fd = pty.fork()
    if not pid:
        os.chdir(work)
        os.execve(binary, args, env)

    tail = bytearray()

    def tick(delay=.45, ready=None):
        # Test after each read rather than sampling a transient after the deadline.

        end = time.monotonic() + delay
        while (left := end - time.monotonic()) > 0 and select.select([fd], [], [], left)[0]:
            try:
                data = os.read(fd, 65536)
            except OSError as err:
                if err.errno != errno.EIO:
                    raise
                raise RuntimeError("host PTY closed (EIO)") from err
            if not data:
                raise RuntimeError("host PTY closed (EOF)")
            tail.extend(data)
            del tail[:-4096]
            stream.feed(data)
            if ready is not None and ready():
                return

    def wait_for(ready, message, timeout=5):
        if not ready():
            tick(timeout, ready)
        assert ready(), message

    def resize(width, height):
        screen.resize(lines=height, columns=width)
        fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack("HHHH", height, width, 0, 0))
        tick()

    def frame():
        return "\n".join(line.rstrip() for line in screen.display)

    def expect(label, timeout=5):
        wait_for(lambda: label in frame(), f"did not render {label!r}", timeout)

    def absent(label, timeout=2, stable=.3):
        """Wait until label leaves the frame, then require a quiet window.

        Negative assertions describe settled UI, but menus and popovers mount
        asynchronously. Waiting for absence and then observing a stable window
        catches both late and immediately-reappearing frames.
        """
        end = time.monotonic() + timeout
        while label in frame():
            assert time.monotonic() < end, f"{label!r} did not disappear"
            tick(.05)
        end = time.monotonic() + stable
        while time.monotonic() < end:
            tick(.05)
            assert label not in frame(), f"{label!r} reappeared"

    def settle(read, expected, timeout=2):
        """Wait, bounded, for a rendered snapshot to converge."""
        wait_for(lambda: read() == expected, "rendered state did not settle", timeout)

    def find_pos(label, rows=None):
        for y in reversed(range(screen.lines) if rows is None else rows):
            line = ""
            for x in range(screen.columns):
                line += screen.buffer[y][x].data
                if line.endswith(label):
                    return x + 2 - len(label), y + 1
        return None

    def pos(label, rows=None):
        point = find_pos(label, rows)
        assert point is not None, label
        return point

    def choose_native_variant(label):
        expect("Select variant")
        first = pos("Select variant")[1]
        last = pos("Build ·")[1] - 1
        rows = range(first, last)
        wait_for(lambda: find_pos(label, rows) is not None,
                 f"native variant picker did not render {label!r}")
        click(pos(label, rows))

    def key(data):
        recent.append((f"{time.monotonic() - started:7.3f}", "key", repr(data)))
        del recent[:-120]
        os.write(fd, data)

    def mouse(point, button=0, up=False):
        x, y = point
        recent.append((f"{time.monotonic() - started:7.3f}", "mouse",
                       f"{'up' if up else 'down'} button={button} at={x},{y}"))
        del recent[:-120]
        os.write(fd, f"\x1b[<{button};{x};{y}{'m' if up else 'M'}".encode())

    def click(point, button=0):
        mouse(point, button)
        mouse(point, button, True)
        tick()

    def click_menu(label):
        expect(label)
        x, y = pos(label)
        point = (x + 2, y)
        # Move through the same terminal path as real hover before clicking.
        # Waiting for the hover repaint proves the row is already hit-testable.
        def background():
            return screen.buffer[y-1][point[0]-1].bg
        mouse((4, 4), 35)
        tick(.12)
        before = background()
        mouse(point, 35)
        wait_for(lambda: background() != before, f"menu row did not react to hover: {label!r}", 2)
        click(point)

    def select_native_model(label, variant, hit=None):
        expect("Search models")
        # Search explicitly: some hosts first render only the recent-model
        # section. Use a partial query distinct from the actual result label.
        key(("Long Unicode" if hit else "Other fi").encode())
        result = hit or label
        wait_for(lambda: find_pos(result) is not None,
                 f"native model search did not render {label!r}")
        click(pos(result))
        # Model metadata can update behind the native follow-up dialog.
        # Settle the picker transition before clicking the prompt again.
        wait_for(lambda: "Select variant" in frame() or
                 ("Search models" not in frame() and f"Build · {label}" in frame()),
                 f"native model picker did not settle for {label!r}")
        if "Select variant" not in frame():
            tick(.3, lambda: "Select variant" in frame())
        if "Select variant" in frame():
            choose_native_variant(variant)
            absent("Select variant")
        absent("Search models")
        expect(f"Build · {label}")

    def selection(timeout=3):
        """Ask the peer plugin what the renderer currently selects.

        The probe is an input handler shortcut, so it observes the live state
        without moving the pointer, sending a mouse event or typing a glyph.
        """
        offset = len(log.read_text()) if log.exists() else 0
        key(b"=")
        end = time.monotonic() + timeout
        while True:
            text = log.read_text() if log.exists() else ""
            for line in text[offset:].splitlines():
                if line.startswith("selection "):
                    return json.loads(line[len("selection "):])
            assert time.monotonic() < end, "selection probe timed out"
            tick(.05)

    def glow(point, enabled=None, button=0):
        if enabled is None:
            enabled = not glow_disabled
        x, y = point
        def cell():
            return screen.buffer[y-1][x-1 + (2 if button == 2 else 0)]
        before = cell()
        center = screen.buffer[y-1][x-1]
        mouse(point, button)
        colors = set()
        end = time.monotonic() + .75
        while time.monotonic() < end:
            tick(.01)
            colors.add(cell().bg)
            assert cell().data == before.data and cell().fg == before.fg
            if button == 2:
                assert screen.buffer[y-1][x-1] == center
        mouse(point, button, True)
        assert cell().bg == before.bg, (point, before, cell())
        assert (len(colors) > 1) == enabled, (point, colors)
        tick()

    def diagnose():
        records = [f"scenario: {scenario}{' ' + tag if tag else ''}",
                   f"platform: {sys.platform} {platform_info.machine()} python {platform_info.python_version()}",
                   f"host: {version}",
                   f"screen: {screen.columns}x{screen.lines}",
                   f"elapsed: {time.monotonic() - started:.1f}s",
                   f"last PTY bytes (escaped): {bytes(tail)!r}", traceback.format_exc()]
        if log.exists():
            lines = log.read_text(errors="ignore").splitlines()
            records.append("peer events (last 40):")
            records.extend("  " + line for line in lines[-40:])
        records.append("inputs (last 40):")
        records.extend("  " + " ".join(entry) for entry in recent[-40:])
        for file in work.rglob("*.log"):
            try:
                lines = file.read_text(errors="ignore").splitlines()
            except OSError:
                continue
            selected = [s[:400] for s in lines
                        if any(k in s.lower() for k in ("peer", "clickable", "error", "warn"))]
            if selected:
                records.append(f"{file} (last 10):")
                records.extend("  " + line for line in selected[-10:])
        records.append("frame:")
        records.append(frame())
        return "\n".join(records)

    def report():
        text = diagnose()
        print(text, flush=True)
        directory = os.environ.get("CLICKABLE_DIAGNOSTICS")
        if not directory:
            return
        path = Path(directory)
        path.mkdir(parents=True, exist_ok=True)
        name = scenario.replace("+", "-")
        (path / f"host-{name}{'-' + tag if tag else ''}-{int(time.time())}.txt").write_text(text + "\n")

    # Two spaces distinguish the popover from the sidebar, even as estimates load.
    initial_usage = "1,234 / 8,000  "
    updated_usage = "2,234 / 8,000  "

    def summary():
        x, y = pos(initial_usage)
        x -= 1
        y -= 1
        width = 30 if usage else 24
        def text(row):
            return "".join(screen.buffer[row][x+j].data for j in range(width))
        assert "Context Details" not in frame()
        assert text(y-1) == " " * width
        assert text(y) == initial_usage.ljust(width-5) + "15.4%"
        share = screen.buffer[y][x+width-1]
        assert not share.bold and share.fg != share.bg
        fills = [screen.buffer[y+1][x+j].bg for j in range(width)]
        used = round(width * 1234 / 8000)
        assert fills[0] != fills[-1] and fills == [fills[0]] * used + [fills[-1]] * (width-used)
        assert text(y+2) == " " * width
        if usage:
            assert text(y+3) == "Breakdown".ljust(width-9) + "Estimated"
            assert not screen.buffer[y+3][x].bold

    def chart():
        x, y = pos("Breakdown")
        x -= 1
        colors = []
        for i, label in enumerate(("Messages", "System Tools", "System Prompt", "Skills", "MCP Tools", "Other")):
            row = screen.buffer[y + 1 + i]
            text = "".join(row[x+j].data for j in range(30))
            assert text.startswith("■ " + label + " ") and text.endswith("%"), text
            assert text[23:25] == "  " and text[22].isdigit(), text
            assert row[x+22].fg == row[x+2].fg != row[x+29].fg
            colors.append(row[x].fg)
        bar = [screen.buffer[y][x+j] for j in range(30)]
        assert all(cell.data == " " and cell.bg in colors for cell in bar)
        return colors, bar

    def burst():
        # Compare two coincident spots with a simultaneous single spot.
        def row():
            return {x: screen.buffer[3][x-1] for x in range(1, 35)}

        def tap(x, button=0):
            mouse((x, 4), button)
            mouse((x, 4), button, True)

        before = row()
        tap(4)
        tap(4)
        tap(16)
        wait_for(lambda: row()[4].bg != before[4].bg and row()[16].bg != before[16].bg
                 and row()[6].bg != row()[18].bg != before[18].bg,
                 "coincident and independent glow did not overlap", .75)
        first = row()
        assert first[4].bg != before[4].bg and first[16].bg != before[16].bg
        assert first[6].bg != first[18].bg != before[18].bg

        tick(.12)
        tap(4, 2)
        tap(28)
        wait_for(lambda: all(row()[x].bg != before[x].bg for x in (4, 16, 28))
                 and row()[6].bg != row()[18].bg, "mixed-button glow did not overlap", .75)
        mixed = row()
        assert all(mixed[x].bg != before[x].bg for x in (4, 16, 28))
        assert mixed[6].bg != mixed[18].bg
        wait_for(lambda: row()[4].bg == before[4].bg and row()[16].bg == before[16].bg
                 and row()[7].bg != before[7].bg and row()[28].bg != before[28].bg,
                 "older glow did not expire before newer glow", .8)
        tail_frame = row()
        assert tail_frame[4].bg == before[4].bg and tail_frame[16].bg == before[16].bg
        assert tail_frame[7].bg != before[7].bg and tail_frame[28].bg != before[28].bg
        settle(row, before)
        for x, cell in row().items():
            initial = before[x]
            assert (cell.data, cell.fg, cell.bg) == (initial.data, initial.fg, initial.bg)

    log = work / "events"
    scenario = ("solo" if solo else "session" if session else "home") + ("+glow-disabled" if glow_disabled else "")
    print(f"scenario {scenario}{' ' + tag if tag else ''}: start", flush=True)
    try:
        resize(120, 40)
        expect("Build ·", 25)
        expect(model)
        if solo:
            glow((4, 4))
            click(pos(" Model"))
            expect("Search models")
            key(b"\x1b")
            absent("Search models")
            click(pos("Build"))
            expect("Plan ·")
            click(pos("Plan"), 2)
            expect("✓ plan")
            key(b"\x1b")
            absent("✓ plan")
            key(b"hello")
            tick(.2)
            key(b"\r")
            expect("1.2K (15%)", 15)
            click(pos("15%)"))
            expect(initial_usage)
            click(pos("模"))
            expect("Search models")
            absent(initial_usage)
            print(f"scenario solo: passed in {time.monotonic() - started:.1f}s", flush=True)
            return
        if session:
            expect("Fixture session")
            tab_y = next(i for i, line in enumerate(screen.display) if "Fixture session" in line)
            click((screen.display[tab_y].index("Fixture session")+3, tab_y+1), 2)
            expect("Copy session ID")
            assert "Copy model ID" not in frame()
            key(b"\x1b")
            tick()
        key(b"\x14")
        expect("· low")
        tick(1.2)
        click(pos(" Model"), 2)
        expect("Switch model", 1)
        expect("Copy model ID", 1)
        expect("Recent models", 1)
        tick(.3)
        x, y = pos("Copy model ID")
        normal = screen.buffer[y-1][x-1].bg
        mouse((x, y), 35)
        tick(.2)
        assert screen.buffer[y-1][x-1].bg != normal
        click(pos("Recent models"))
        expect("Copy model ID")
        click(pos("Build"))
        absent("Copy model ID")
        assert "Build ·" in frame()
        # The outside click can create a native text selection. Clear it
        # on blank terminal space before asserting a new right-click menu.
        if selection()["text"]:
            click((4, 4))
            assert not selection()["text"], "outside-dismiss left a text selection"
        click(pos(" Model"), 2)
        expect("Switch model")
        key(b"\x1b")
        tick()
        assert "Switch model" not in frame()
        mouse(pos("Build"), 2)
        mouse(pos("low"), 2, True)
        click(pos("low"), 6)
        assert "✓ low" not in frame() and "✓ build" not in frame()
        click(pos("low"), 2)
        expect("✓ low", 1)
        key(b"\x03")
        tick()
        assert "✓ low" not in frame()
        click(pos("low"), 2)
        expect("✓ low")
        key(b"\x1b[O")
        tick()
        assert "✓ low" not in frame()
        key(b"\x1b[I")
        tick()
        click(pos("low"), 2)
        expect("✓ low")
        click(pos("high"))
        expect("· high")
        click(pos("high"), 2)
        click(pos("low"))
        expect("· low")
        click(pos("Build"), 2)
        expect("✓ build", 1)
        click(pos("reviewer"))
        expect("Reviewer ·")
        click(pos("Reviewer"), 2)
        click(pos("build"))
        expect("Build ·")
        click(pos(" Model"), 2)
        click_menu("Switch model")
        expect("Search models")
        select_native_model("Other fixture", "Default")
        click(pos("Other fixture"), 2)
        expect("✓ Other fixture")
        click_menu("Switch model")
        expect("Search models")
        select_native_model(model, "low", hit="模")
        click(pos(" Model"), 2)
        click_menu("Other fixture")
        expect("Build · Other fixture")
        click(pos("Other fixture"), 2)
        click_menu("模")
        expect(model)
        expect("· low")
        glow((4, 4))
        glow((4, 4), button=2)
        if not glow_disabled:
            burst()
        key(b"glowtest")
        expect("glowtest")
        tick()
        glow(pos("glowtest"))
        key(b"\x05\x15")
        tick()
        assert "glowtest" not in frame()
        click(pos("low"))
        expect("Select variant")
        expect("Default")
        choose_native_variant("high")
        expect("· high")
        tick()
        click(pos("Build"))
        expect("Plan ·")
        key(b"\x1b[Z")
        expect("Reviewer ·")
        key(b"\x1b[Z")
        expect("Build ·")
        tick()
        # The model label is actionable across its text, but its left padding is not.
        point = pos("模")
        click((point[0]-1, point[1]))
        absent("Search models")
        for space in (pos(" Fixture"), pos(" Model")):
            click(space)
            expect("Search models")
            key(b"\x1b")
            tick()
        absent("Search models")
        # Dragging over the label selects text instead of activating it.
        point = pos("模")
        mouse(point)
        mouse((point[0]+5, point[1]), 32)
        tick(.2)
        key(b"?")
        tick(.2)
        mouse(point, 32)
        mouse(point, up=True)
        tick()
        absent("Search models")
        assert "selected" in log.read_text()
        # A press on the label released over the agent label must not act.
        point = pos("模")
        mouse(point)
        mouse(pos("Build"), up=True)
        tick()
        assert "Build ·" in frame()
        absent("Search models")
        # Wheel input never opens the picker.
        click(pos("模"), 4)
        absent("Search models")
        # Right-click is suppressed only by a selection that carries text. A
        # drag that returns to its origin leaves an empty selection, and whether
        # a press alone selects text is platform dependent, so drag forward and
        # verify the live selection before asserting the menu stays closed.
        point = pos("模")
        mouse(point)
        mouse((point[0]+8, point[1]), 32)
        mouse((point[0]+8, point[1]), up=True)
        tick()
        selected = selection()
        assert selected["text"], selected
        absent("Search models")
        click(pos("模"), 2)
        absent("Switch model")
        absent("Search models")
        # Left clicks keep working while text is selected.
        point = pos("模")
        click((point[0]+1, point[1]))
        expect("Search models")
        key(b"\x1b")
        tick()
        mouse(point)
        resize(80, 24)
        mouse(pos("模"), up=True)
        tick()
        absent("Search models")
        old = pos("Build")
        key(b"\x18")
        tick(.12)
        key(b"m")
        expect("Search models")
        tick()
        glow(pos("Search models"))
        click(old)
        if "Search models" in frame():
            key(b"\x1b")
        tick()
        expect("Build ·")
        click(pos("模"))
        expect("Search models")
        key(b"\x1b")
        tick()
        assert "down" in log.read_text()
        click(pos("模"), 2)
        expect("Switch model")
        resize(40, 24)
        assert "Switch model" not in frame()
        expect("模")
        assert "…" in next(line for line in screen.display if "模" in line)
        click(pos("模"))
        expect("Search models")
        key(b"\x1b")
        tick()
        resize(120, 40)
        if session:
            mouse(pos("Build"))
            key(b"~")
            expect("Second session")
            tick()
            mouse(pos("Build"), up=True)
            tick()
            expect("Build ·")
            click(pos("Build"), 2)
            expect("✓ build")
            key(b"~")
            tick()
            absent("✓ build")
            expect("Fixture session")
            absent("% used")
            absent("%)")
            key(b"hello")
            tick(.2)
            key(b"\r")
            expect("1.2K (15%)", 15)
            tick()
            if new_footer:
                expect("50% cache")
                click(pos("50% cache"))
                absent(initial_usage)
            start = pos("1.2K")
            click(start)
            expect(initial_usage)
            click(start)
            absent(initial_usage)
            point = pos("15%)")
            def area():
                x, y = point
                # Include the padding and the extra row traversed during the fade.
                return [(cell.data, cell.bg) for row in range(y-17, y-1)
                        for cell in (screen.buffer[row][j] for j in range(x-42, x+2))]
            tick(.15)  # Let the preceding 500 ms click glow finish.
            before = area()
            click(point)
            expect(initial_usage)
            assert "Remaining" not in frame()
            if usage:
                expect("Estimated")
                expect("System Prompt")
                tick(.35)
                initial = chart()
                x, y = pos("MCP Tools")
                glow((x-2, y))
                assert chart() == initial
            else:
                assert "Breakdown" not in frame()
            summary()
            assert pos(initial_usage)[1] < point[1]
            click(pos(initial_usage))
            expect(initial_usage)
            click(point)
            absent(initial_usage)
            tick(.15)
            settle(area, before)
            click(point)
            expect(initial_usage)
            click((2, 4))
            absent(initial_usage)
            for _ in range(3):
                mouse(point)
                mouse(point, up=True)
                tick(.06)
            tick()
            assert frame().count(initial_usage) == 1
            if usage:
                assert chart() == initial
            # Send the first text immediately after one native editor click.
            editor = (7, pos("Build ·")[1] - 2)
            mouse(editor)
            mouse(editor, up=True)
            key(b"abc123")
            expect("abc123")
            absent(initial_usage)
            key(b"\x15")
            tick()
            click(point)
            expect(initial_usage)
            key(b"first-key")
            expect("first-key")
            tick()
            absent(initial_usage)
            key(b"\x15")
            tick()
            click(point)
            click(pos("模"), 0)
            expect("Search models")
            absent(initial_usage)
            key(b"\x1b")
            tick()
            click(point)
            click(pos("Build ·"), 2)
            expect("✓ build")
            absent(initial_usage)
            key(b"\x1b")
            tick()
            click(point)
            expect(initial_usage)
            resize(38, 11)
            tick()
            last = "Other" if usage else "15.4%"
            wheel = pos(initial_usage)
            for _ in range(20):
                mouse(wheel, 65)
            expect(last)
            for _ in range(30):
                mouse(pos(last), 64)
            expect(initial_usage)
            key(b"\x1b")
            tick()
            resize(180, 50)
            expect("15% used")
            if usage:
                expect("Token Usage")
            if new_footer:
                expect("50% cached")
                click(pos("50% cached"))
                absent(initial_usage)
            # The optional Token Usage section has its own Context label.
            # Click the native heading, aligned two rows above its percentage.
            context_x, used_y = pos("15% used")
            heading = (context_x, used_y - 2)
            assert "".join(screen.buffer[heading[1]-1][x].data
                           for x in range(context_x-1, context_x+6)) == "Context"
            click(heading)
            expect(initial_usage)
            click(pos("1,234 tokens"))
            absent(initial_usage)
            click(pos("15% used"))
            expect(initial_usage)
            side = pos("15% used")
            summary_pos = pos(initial_usage)
            assert summary_pos[1] == side[1] + 1 and summary_pos[0] < side[0]
            footer = pos("15%)")
            for entry in (footer, side, footer):
                mouse(entry)
                mouse(entry, up=True)
                tick(.055)
            tick()
            assert pos(initial_usage)[1] < footer[1] and frame().count(initial_usage) == 1
            click(side)
            assert pos(initial_usage) == summary_pos
            resize(120, 40)
            absent(initial_usage)
            resize(180, 50)
            click(pos("15% used"))
            expect(initial_usage)
            key(b"~")
            expect("Second session")
            tick()
            absent(initial_usage)
            key(b"~")
            expect("Fixture session")
            tick()
            resize(120, 40)
            absent("15% used")
            resize(180, 50)
            expect("15% used")
            stream_finish.clear()
            key(b"clickable_stream_fixture_742")
            tick(.2)
            key(b"\r")
            expect("Streaming")
            click(pos("15% used"))
            expect(initial_usage)
            stream_finish.set()
            expect(updated_usage)
            expect("27.9%")
            if usage:
                expect("Estimated")
            key(b"\x1b")
            tick()
            absent(updated_usage)
            resize(120, 40)
            key(b"@")
            tick()
            click(pos("28%)"))
            expect(updated_usage)
            key(b"!")
            tick()
            absent(updated_usage)
            key(b"@")
            tick()
        click(pos("Build"), 2)
        expect("✓ build")
        key(b"@")
        tick()
        click(pos("Build"))
        expect("Plan ·")
        click(pos("Plan"), 2)
        expect("✓ plan")
        key(b"!")
        tick()
        absent("✓ plan")
        assert "restored" in log.read_text()
        glow((4, 4), False)
        click(pos("Plan"))
        assert "Plan ·" in frame()
        print(f"scenario {scenario}{' ' + tag if tag else ''}: passed in {time.monotonic() - started:.1f}s", flush=True)
    except BaseException:
        print(f"scenario {scenario}{' ' + tag if tag else ''}: FAILED", flush=True)
        report()
        raise
    finally:
        stream_finish.set()
        os.close(fd)
        # pty.fork() makes the child a session leader. Fall back to its PID
        # if teardown races child startup, and never block indefinitely on it.
        for sig, timeout in ((signal.SIGTERM, 3), (signal.SIGKILL, 2)):
            try:
                os.killpg(pid, sig)
            except ProcessLookupError:
                try:
                    os.kill(pid, sig)
                except ProcessLookupError:
                    pass
            deadline = time.monotonic() + timeout
            while time.monotonic() < deadline:
                if os.waitpid(pid, os.WNOHANG)[0] == pid:
                    break
                time.sleep(.05)
            else:
                continue
            break
        else:
            raise RuntimeError(f"OpenCode PTY process {pid} did not exit after SIGKILL")


class Fixture(BaseHTTPRequestHandler):
    def do_POST(self):
        second = b"clickable_stream_fixture_742" in self.rfile.read(int(self.headers["Content-Length"]))
        tokens = 2200 if second else 1200
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.end_headers()
        content = "Streaming" if second else "Done."
        for delta, finish in [({"role": "assistant", "content": content}, None), ({}, "stop")]:
            if second and finish and not stream_finish.wait(timeout=20):
                return  # Expectation exposes a missing release; never hang the fixture.
            data = {"id":"chatcmpl-test","object":"chat.completion.chunk","model":"fixture",
                    "choices":[{"index":0,"delta":delta,"finish_reason":finish}],
                    "usage":{"prompt_tokens":tokens,"prompt_tokens_details":{"cached_tokens":600},
                             "completion_tokens":34,"total_tokens":tokens + 34}}
            self.wfile.write(("data: "+json.dumps(data)+"\n\n").encode())
        self.wfile.write(b"data: [DONE]\n\n")

server = ThreadingHTTPServer(("127.0.0.1", 0), Fixture)
threading.Thread(target=server.serve_forever, daemon=True).start()
provider["options"]["baseURL"] = f"http://127.0.0.1:{server.server_port}/v1"

scenarios = {
    "solo": {"session": True, "solo": True},
    "home": {"session": False},
    "session": {"session": True},
    "glow": {"session": True, "glow_disabled": True},
}
selected = [name.strip() for name in os.environ.get("CLICKABLE_SCENARIOS", "home,session,glow").split(",") if name.strip()]
unknown = [name for name in selected if name not in scenarios]
if unknown:
    raise SystemExit(f"unknown CLICKABLE_SCENARIOS: {', '.join(unknown)}")
repeats = int(os.environ.get("CLICKABLE_REPEAT", "1"))
for run in range(1, repeats + 1):
    for name in selected:
        tag = f"run {run}/{repeats}" if repeats > 1 else ""
        with tempfile.TemporaryDirectory(prefix="click-") as directory:
            exercise(Path(directory).resolve(), tag=tag, **scenarios[name])
