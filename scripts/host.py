"""Exercise the installed tarball via terminal input. Requires pyte and OpenCode 2."""
import fcntl
import json
import os
from pathlib import Path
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
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pyte

binary = shutil.which(os.environ.get("OPENCODE_BIN", "opencode"))
archive = Path(sys.argv[1]).resolve()
version = subprocess.check_output([binary, "--version"], text=True).strip()
print(version, flush=True)
model = "模型 Fixture Model With A Long Unicode Name"
provider = {
    "npm": "@ai-sdk/openai-compatible", "name": "Fixture Provider",
    "options": {"baseURL": "http://127.0.0.1:9/v1", "apiKey": "fixture"},
    "models": {"second": {"name": "Other fixture", "limit": {"context": 8000, "output": 512}}, "fixture": {
        "name": model, "limit": {"context": 8000, "output": 512},
        "variants": {v: {"reasoningEffort": v} for v in ("low", "high")},
    }},
}


def exercise(work, session, glow_disabled=False):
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
    (plugins / "a-peer").symlink_to("../local/peer")
    (plugins / "opencode-clickable").symlink_to("../local/node_modules/opencode-clickable")
    usage = os.environ.get("TOKEN_USAGE_DIR")
    if usage and session:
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
    screen = pyte.Screen(120, 36)
    stream = pyte.ByteStream(screen)
    pid, fd = pty.fork()
    if not pid:
        os.chdir(work)
        os.execve(binary, args, env)

    def tick(delay=.45):
        end = time.monotonic() + delay
        while (left := end - time.monotonic()) > 0 and select.select([fd], [], [], left)[0]:
            data = os.read(fd, 65536)
            if not data:
                raise RuntimeError("host exited")
            stream.feed(data)

    def resize(width, height):
        screen.resize(lines=height, columns=width)
        fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack("HHHH", height, width, 0, 0))
        tick()

    def frame():
        return "\n".join(line.rstrip() for line in screen.display)

    def expect(label, timeout=5):
        end = time.monotonic() + timeout
        while label not in frame():
            assert time.monotonic() < end, label
            tick(.1)

    def pos(label):
        for y in reversed(range(screen.lines)):
            line = ""
            for x in range(screen.columns):
                line += screen.buffer[y][x].data
                if line.endswith(label):
                    return x + 2 - len(label), y + 1
        raise AssertionError(label)

    def key(data):
        os.write(fd, data)

    def mouse(point, button=0, up=False):
        x, y = point
        key(f"\x1b[<{button};{x};{y}{'m' if up else 'M'}".encode())

    def click(point, button=0):
        mouse(point, button)
        mouse(point, button, True)
        tick()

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
        tick(.15)
        first = row()
        assert first[4].bg != before[4].bg and first[16].bg != before[16].bg
        assert first[6].bg != first[18].bg != before[18].bg

        tap(4, 2)
        tap(28)
        tick(.1)
        mixed = row()
        assert all(mixed[x].bg != before[x].bg for x in (4, 16, 28))
        assert mixed[6].bg != mixed[18].bg
        tick(.29)
        tail = row()
        assert tail[4].bg == before[4].bg and tail[16].bg == before[16].bg
        assert tail[7].bg != before[7].bg and tail[28].bg != before[28].bg
        tick(.3)
        for x, cell in row().items():
            initial = before[x]
            assert (cell.data, cell.fg, cell.bg) == (initial.data, initial.fg, initial.bg)

    log = work / "events"
    try:
        resize(120, 36)
        expect("Build ·", 25)
        expect(model)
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
        assert "Copy model ID" not in frame() and "Build ·" in frame()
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
        click(pos("Switch model"))
        expect("Search models")
        click(pos("Other fixture"))
        if "Select variant" in frame():
            click(pos("Default"))
        expect("Build · Other fixture")
        click(pos("Other fixture"), 2)
        expect("✓ Other fixture")
        click(pos("Switch model"))
        expect("Search models")
        click(pos("模"))
        if "Select variant" in frame():
            click(pos("low"))
        expect(model)
        click(pos(" Model"), 2)
        click(pos("Other fixture"))
        expect("Build · Other fixture")
        click(pos("Other fixture"), 2)
        click(pos("模"))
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
        click(pos("high"))
        expect("· high")
        tick()
        click(pos("Build"))
        expect("Plan ·")
        key(b"\x1b[Z")
        expect("Reviewer ·")
        key(b"\x1b[Z")
        expect("Build ·")
        tick()
        point = pos("模")
        click((point[0]-1, point[1]))
        assert "Search models" not in frame()
        for space in (pos(" Fixture"), pos(" Model")):
            click(space)
            expect("Search models")
            key(b"\x1b")
            tick()
        mouse(point)
        mouse((point[0]+5, point[1]), 32)
        tick(.2)
        key(b"?")
        tick(.2)
        mouse(point, 32)
        mouse(point, up=True)
        tick()
        assert "Search models" not in frame()
        assert "selected" in log.read_text()
        mouse(point)
        mouse(pos("Build"), up=True)
        tick()
        assert "Build ·" in frame() and "Search models" not in frame()
        click(point, 4)
        assert "Search models" not in frame()
        click(point, 2)
        assert "Search models" not in frame() and "Switch model" not in frame()
        tick()
        click((point[0]+1, point[1]))
        expect("Search models")
        key(b"\x1b")
        tick()
        mouse(point)
        resize(80, 28)
        mouse(pos("模"), up=True)
        tick()
        assert "Search models" not in frame()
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
        resize(120, 36)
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
            assert "✓ build" not in frame()
            expect("Fixture session")
            assert "% used" not in frame() and "%)" not in frame()
            key(b"hello")
            tick(.2)
            key(b"\r")
            expect("1.2K (15%)", 15)
            tick()
            start = pos("1.2K")
            click(start)
            expect(initial_usage)
            click(start)
            assert initial_usage not in frame()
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
            assert initial_usage not in frame()
            tick(.15)
            assert area() == before
            click(point)
            expect(initial_usage)
            click((2, 4))
            assert initial_usage not in frame()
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
            assert initial_usage not in frame()
            key(b"\x15")
            tick()
            click(point)
            expect(initial_usage)
            key(b"first-key")
            expect("first-key")
            tick()
            assert initial_usage not in frame()
            key(b"\x15")
            tick()
            click(point)
            click(pos("模"), 0)
            expect("Search models")
            assert initial_usage not in frame()
            key(b"\x1b")
            tick()
            click(point)
            click(pos("Build ·"), 2)
            expect("✓ build")
            assert initial_usage not in frame()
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
            resize(170, 38)
            expect("15% used")
            if usage:
                expect("Token Usage")
            # The optional Token Usage section has its own Context label.
            # Click the native heading, aligned two rows above its percentage.
            context_x, used_y = pos("15% used")
            heading = (context_x, used_y - 2)
            assert "".join(screen.buffer[heading[1]-1][x].data
                           for x in range(context_x-1, context_x+6)) == "Context"
            click(heading)
            expect(initial_usage)
            click(pos("1,234 tokens"))
            assert initial_usage not in frame()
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
            resize(120, 36)
            assert initial_usage not in frame()
            resize(170, 38)
            click(pos("15% used"))
            expect(initial_usage)
            key(b"~")
            expect("Second session")
            tick()
            assert initial_usage not in frame()
            key(b"~")
            expect("Fixture session")
            tick()
            resize(120, 36)
            assert "15% used" not in frame()
            resize(170, 38)
            expect("15% used")
            key(b"clickable_stream_fixture_742")
            tick(.2)
            key(b"\r")
            expect("Streaming")
            click(pos("15% used"))
            expect(initial_usage)
            expect(updated_usage)
            expect("27.9%")
            if usage:
                expect("Estimated")
            key(b"\x1b")
            tick()
            assert updated_usage not in frame()
            resize(120, 36)
            key(b"@")
            tick()
            click(pos("28%)"))
            expect(updated_usage)
            key(b"!")
            tick()
            assert updated_usage not in frame()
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
        assert "✓ plan" not in frame()
        assert "restored" in log.read_text()
        glow((4, 4), False)
        click(pos("Plan"))
        assert "Plan ·" in frame()
        print("session" if session else "home", "passed", "(glow disabled)" if glow_disabled else "", flush=True)
    except BaseException:
        for file in work.rglob("*.log"):
            print([s[:400] for s in file.read_text(errors="ignore").splitlines() if any(k in s.lower() for k in ["peer","clickable","error","warn"])][-10:])
        print(frame(), log.read_text() if log.exists() else "no peer", flush=True)
        raise
    finally:
        os.close(fd)
        try:
            os.killpg(pid, signal.SIGTERM)
        except ProcessLookupError:
            pass
        os.waitpid(pid, 0)


class Fixture(BaseHTTPRequestHandler):
    def do_POST(self):
        second = b"clickable_stream_fixture_742" in self.rfile.read(int(self.headers["Content-Length"]))
        tokens = 2200 if second else 1200
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.end_headers()
        content = "Streaming" if second else "Done."
        for delta, finish in [({"role": "assistant", "content": content}, None), ({}, "stop")]:
            if second and finish:
                time.sleep(2)
            data = {"id":"chatcmpl-test","object":"chat.completion.chunk","model":"fixture",
                    "choices":[{"index":0,"delta":delta,"finish_reason":finish}],
                    "usage":{"prompt_tokens":tokens,"completion_tokens":34,"total_tokens":tokens + 34}}
            self.wfile.write(("data: "+json.dumps(data)+"\n\n").encode())
        self.wfile.write(b"data: [DONE]\n\n")

server = ThreadingHTTPServer(("127.0.0.1", 0), Fixture)
threading.Thread(target=server.serve_forever, daemon=True).start()
provider["options"]["baseURL"] = f"http://127.0.0.1:{server.server_port}/v1"

for session in (False, True):
    with tempfile.TemporaryDirectory(prefix="click-") as directory:
        exercise(Path(directory).resolve(), session)

with tempfile.TemporaryDirectory(prefix="click-") as directory:
    exercise(Path(directory).resolve(), session=True, glow_disabled=True)
