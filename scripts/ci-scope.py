"""Print whether CI needs to run; only known documentation files can skip it."""
import os
from pathlib import PurePosixPath
import re
import subprocess
import sys


def git(*args):
    return subprocess.check_output(["git", *args], stderr=subprocess.PIPE)


def commit(value):
    if not re.fullmatch(r"[a-f0-9]{40}", value) or value == "0" * 40:
        raise ValueError("missing commit")
    return value


def docs_only(paths):
    for path in paths:
        if path in {b"README.md", b"README.zh-CN.md", b"assets/demo-dark.svg", b"assets/demo-light.svg"}:
            continue
        file = PurePosixPath(os.fsdecode(path))
        if not (len(file.parts) >= 2 and file.parts[0] == "docs" and file.suffix == ".md"):
            return False
    return bool(paths)


def needs_ci(env):
    match env.get("EVENT"):
        case "push":
            base = commit(env.get("BEFORE", ""))
            head = commit(env.get("GITHUB_SHA", ""))
            # Unknown history (e.g. a force push) is not a docs-only guarantee.
            git("merge-base", "--is-ancestor", base, head)
        case "pull_request":
            head = commit(env.get("PR_HEAD", ""))
            base = git("merge-base", commit(env.get("PR_BASE", "")), head).decode().strip()
        case _:
            return True
    paths = git("diff", "--name-only", "-z", "--no-renames", base, head, "--").split(b"\0")[:-1]
    return not docs_only(paths)


if __name__ == "__main__":
    try:
        run = needs_ci(os.environ)
    except (ValueError, subprocess.CalledProcessError) as err:
        print(f"::warning::Change comparison unavailable; running full CI ({err}).", file=sys.stderr)
        run = True
    print(f"run={str(run).lower()}")
