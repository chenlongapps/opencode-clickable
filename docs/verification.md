# Compatibility verification

[README](../README.md) · [Architecture](architecture.md) · [CI workflow](../.github/workflows/ci.yml)

### Evidence and scope

| Environment | OpenCode | Evidence |
| --- | --- | --- |
| macOS arm64 | 2.5.0, 2.5.1 | Previously tested by the project |
| Linux arm64 container | 2.5.0, 2.5.1 | Previously tested by the project |
| Linux x86_64 PTY | 2.5.0, 2.5.1 | Mouse manager refactor: packaged home, session and glow-disabled session checks passed on both versions. |
| macOS arm64 | 2.5.1 | Local documentation review on 2026-12-16. Package checks and the home and session PTY suite passed. |

During the review, `opencode plugin add opencode-clickable@latest` installed npm version `0.1.0` in a temporary profile and wrote the package specifier to the global `cli.json`. Separate PTY checks exercised a clean source checkout via file URL and the installed package with `options.clickGlow` set to `false`. Both opened the model picker and context menu. The default checkout showed glow and the configured package suppressed it.

CI targets `ubuntu-latest` and `macos-latest` with both versions. A matrix entry records coverage, not a passing result. In [run 49755241028](https://github.com/chenlongapps/opencode-clickable/actions/runs/49755241028), packaging and three host jobs passed. The macOS 2.5.1 job failed. The local pass does not resolve that failure. See [CI history](https://github.com/chenlongapps/opencode-clickable/actions/workflows/ci.yml) for subsequent runs.

### Reproduce the checks

Follow [Development](../README.md#development). Use the same archive for each host and change `OPENCODE_BIN` to the absolute path of each binary. The PTY suite needs a POSIX environment, symlinks and permission to start a local standalone server.

- TypeScript checks without emitting files. [Unit tests](../tests) cover frame decoding, gestures, menu behavior, glow and lifecycle handling.
- [Package validation](../scripts/check-package.mjs) checks the exact archive allowlist, compares file contents, checks dependency and script declarations, then uses Node package self-reference to import `opencode-clickable/tui` outside `node_modules`.
- [Host tests](../scripts/host.py) install the tarball offline in isolated homes and use a [peer plugin](../scripts/peer/tui.ts) to observe event chaining and restoration. Python and pyte send terminal input and inspect rendered cells on the dark home screen and in a light session. A second session repeat runs with `OPENCODE_CLICKABLE_GLOW=0`.
- Coverage includes pickers, recent models, variants, custom agents, tab menus, missed releases, drag selection, wide and truncated labels, route changes, resizing, overlapping glows and cleanup. A visible copy action cannot establish that a system clipboard received data.
- CI uses Node 26, Python 3.13 and pyte 0.8.2. It packs once, records SHA-256 and retains the artifact for seven days. Each host job checks the digest and binary version before running the suite.

### Context Details

The 2.5.1 macOS arm64 PTY check uses OpenTUI 0.9.13, isolated configuration and a loopback OpenAI-compatible streaming fixture. A report of 1,234 tokens against 8,000 renders as 15% in OpenCode and 15.4% in the popover. The next report updates the display to 27.9% and 2,234 / 8,000 while the popover is open. The suite checks both entry points, the extended footer and sidebar click regions, repeated clicks across one block, sidebar visibility after resizing, single-click editor input, outside dismissal, wheel scrolling at 38 × 11, session changes, Escape and unloading. [Context tests](../tests/context.test.ts) cover compaction, reverts, model selection, missing usage, cache accounting, stale frames and optional RPC validation.

The default host test omits Token Usage. To repeat the combined check, set `TOKEN_USAGE_DIR` to a trusted, dependency-installed checkout or installed package directory (tested with 0.5.45). The session test also checks its sidebar title and the estimated breakdown. Set `CLICKABLE_TEST_THEME` to a dark-mode custom theme JSON file to test a different palette. The local combined check used a grayscale theme. The packaged Linux x86_64 check covers Context Details on both 2.5.0 and 2.5.1.

### Limits and manual checks

Only stable 2.5.x hosts with mouse input enabled pass the version gate. Earlier versions were not tested. Other release lines and prereleases stay inactive. Repeat the suite for new patches because private host interfaces and prompt layout can change.

A PTY bypasses terminal application preferences. For each real terminal, record OS, architecture, OpenCode and terminal versions, any multiplexer and mouse settings. Check both themes, both buttons, text dragging, menu scrolling, dismissal and clipboard delivery. Check glow over the prompt, blank space and dialogs, then disable it and repeat label clicks.

VS Code's integrated terminal and iTerm2 may handle right clicks locally. Neither is certified or ruled out. Test press and release separately before attributing a missing menu to the plugin. Other platforms, terminal emulators and remote setups require their own verification.
