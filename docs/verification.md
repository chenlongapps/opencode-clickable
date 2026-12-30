# Compatibility verification

[README](../README.md) · [Architecture](architecture.md) · [CI workflow](../.github/workflows/ci.yml)

### Evidence and scope

| Environment | OpenCode | Evidence |
| --- | --- | --- |
| macOS arm64 | 2.5.1, 2.6.0 | [Compatibility review](compatibility-2.6.zh-CN.md) with isolated PTYs and Token Usage 0.5.45. |
| macOS arm64 | 2.7.0 | [Compatibility review](compatibility-2.7.zh-CN.md): version gate removed, packaged full PTY suite passed on 2026-12-30. |
| macOS arm64 | 2.5.0, 2.5.1 | Previously tested by the project |
| Linux arm64 container | 2.5.0, 2.5.1 | Previously tested by the project |
| Linux x86_64 PTY | 2.5.0, 2.5.1 | Mouse manager refactor: packaged home, session and glow-disabled session checks passed on both versions. |
| macOS arm64 | 2.5.0, 2.5.1 | Local documentation review on 2026-12-16. Package checks and the home and session PTY suite passed. |
| macOS arm64 | 2.5.1 | Host stability fix: full suite passed and the glow-disabled scenario passed 10 consecutive runs on 2026-12-17. |
| macOS arm64 | 2.5.0 | Host stability fix: full suite passed locally from the published `@opencode/cli-darwin-arm64@2.5.0` package. |
| ubuntu-latest, macos-latest | 2.5.0, 2.5.1 | Host stability fix: [run 49976921491](https://github.com/chenlongapps/opencode-clickable/actions/runs/49976921491) passed packaging and all four host jobs. |

During the review, `opencode plugin add opencode-clickable@latest` installed npm version `0.1.0` in a temporary profile and wrote the package specifier to the global `cli.json`. Separate PTY checks exercised a clean source checkout via file URL and the installed package with `options.clickGlow` set to `false`. Both opened the model picker and context menu. The default checkout showed glow and the configured package suppressed it.

CI targets `ubuntu-latest` with 2.5.0, 2.5.1, 2.6.0 and 2.7.0. macOS arm64 coverage comes from local runs only, because hosted macOS runners are frequently unavailable and GitHub caps their capacity. A matrix entry records coverage, not a passing result. In [run 49755241028](https://github.com/chenlongapps/opencode-clickable/actions/runs/49755241028), packaging and three host jobs passed. The macOS 2.5.1 job failed. The local pass does not resolve that failure. See [CI history](https://github.com/chenlongapps/opencode-clickable/actions/workflows/ci.yml) for subsequent runs.

### macOS host flake

Runs [49971250101](https://github.com/chenlongapps/opencode-clickable/actions/runs/49971250101), [49971425592](https://github.com/chenlongapps/opencode-clickable/actions/runs/49971425592) and [49971432898](https://github.com/chenlongapps/opencode-clickable/actions/runs/49971432898) failed only on macOS, in the glow-disabled scenario, at the right-click assertion after a drag over the model label. The frame showed the model context menu.

The menu rule is: a right click is ignored while the renderer reports selected text, because the menu checks `getSelectedText()`; a selection without text still opens the menu. The suite created its selection with a press and release on the label, which produces a one-cell selection whose text depends on the platform and on the exact cell hit. On those runs the selection carried no text, so the plugin opened the menu correctly and the assertion was wrong. The failure reproduces locally by starting the same press on a blank padding cell.

The suite now drags forward across the label, confirms through the peer probe that the live selection carries text, and only then asserts suppression over a quiet window. Negative assertions for menus and popovers wait for the label to leave and then require it to stay away; pixel comparisons converge with a bounded wait. No assertion was relaxed: the context menu is still required to stay closed while text is selected and to open when nothing is selected. Disabling the selection check in the plugin makes the suite fail at the suppressed-menu assertion, so the stronger test still detects that regression.

After the change, the packaged archive passed the full suite on macOS arm64 with 2.5.1 and with a locally installed 2.5.0. The glow-disabled scenario, the one that failed on runners, passed 10 consecutive runs on 2.5.1. Linux coverage in this change comes from the CI matrix only.

### Runner capacity and CI triggers

In CI [#23](https://github.com/chenlongapps/opencode-clickable/actions/runs/50837456736) and [#24](https://github.com/chenlongapps/opencode-clickable/actions/runs/50837472522), three macOS jobs were cancelled with no assigned runner or executed steps. Their check annotations say the hosted jobs were not acquired after multiple attempts and cite macOS arm64 capacity constraints. Packaging, all Linux jobs, and every macOS job that actually acquired a runner passed. These cancellations are distinct from the earlier test assertion failure; a longer in-job timeout cannot fix runner acquisition.

On main pushes and pull requests, a lightweight job checks the Git diff. Only the two README files, the two README demos, and Markdown under `docs/` can skip packaging and the host matrix. Unknown comparisons run the full suite, as do manual CI runs and Release's reusable CI call. This skips jobs rather than filtering out the workflow, so the existing check names are preserved. Packaging and each host combination cancel superseded work for the same push branch or PR; docs-only checks never cancel an in-progress code check. Release jobs use separate groups.

Model switches wait for hit-testable menu rows, searchable model results and any native variant picker before using the prompt again. Variant options are located inside the picker rather than on the underlying prompt. Transient glow assertions watch for rendered states while preserving the overlap and expiry expectations. The streaming fixture sends its final event only after the test observes the old usage in the open popover. Host failures record the traceback, the last PTY bytes and the rendered frame; process teardown bounds graceful termination and escalation. The host test step has a 12-minute timeout within an 18-minute job, leaving time to upload available diagnostics.

### Reproduce the checks

Follow [Development](../README.md#development). Use the same archive for each host and change `OPENCODE_BIN` to the absolute path of each binary. The PTY suite needs a POSIX environment, symlinks and permission to start a local standalone server.

- TypeScript checks without emitting files. [Unit tests](../tests) cover frame decoding, gestures, menu behavior, glow and lifecycle handling.
- [Package validation](../scripts/check-package.mjs) checks the exact archive allowlist, compares file contents, checks dependency and script declarations, then uses Node package self-reference to import `opencode-clickable/tui` outside `node_modules`.
- [Host tests](../scripts/host.py) install the tarball offline in isolated homes and use a [peer plugin](../scripts/peer/tui.ts) to observe event chaining and restoration. Python and pyte send terminal input and inspect rendered cells on the dark home screen, in a light session, and in the same session with `OPENCODE_CLICKABLE_GLOW=0`. Set `CLICKABLE_SCENARIOS` (`home`, `session`, `glow`, or `solo` for a session without the peer or Token Usage) and `CLICKABLE_REPEAT` to rerun a subset. Every scenario uses its own temporary profile and TUI process.
- Positive checks wait for UI state instead of sleeping. Negative checks wait, bounded, for the label to leave and then observe a quiet window, so a menu or popover that mounts late cannot pass by accident. Pixel snapshots converge through a bounded `settle` wait. The peer plugin answers a `=` probe with the live renderer selection, so tests can verify a selection before relying on it.
- Coverage includes pickers, recent models, variants, custom agents, tab menus, missed releases, drag selection, wide and truncated labels, route changes, resizing, overlapping glows and cleanup. A visible copy action cannot establish that a system clipboard received data.
- CI uses Node 26, Python 3.13 and pyte 0.8.2. It packs once, records SHA-256 and retains the artifact for seven days. Host jobs expose digest verification, dependency installation, OpenCode installation, version verification and the suite as separate steps. Only pip and npm downloads retry (three attempts, 5 s and 10 s backoff); assertions, type checks and digests never retry. Set `CLICKABLE_DIAGNOSTICS` to a directory to write a failure report with the frame, recent inputs, peer events, window size, platform, host version and scenario. CI uploads that directory as an artifact when a host job fails.

### Context Details

The 2.5.1 macOS arm64 PTY check uses OpenTUI 0.9.13, isolated configuration and a loopback OpenAI-compatible streaming fixture. A report of 1,234 tokens against 8,000 renders as 15% in OpenCode and 15.4% in the popover. The next report updates the display to 27.9% and 2,234 / 8,000 while the popover is open. The suite checks both entry points, the extended footer and sidebar click regions, repeated clicks across one block, sidebar visibility after resizing, single-click editor input, outside dismissal, wheel scrolling at 38 × 11, session changes, Escape and unloading. [Context tests](../tests/context.test.ts) cover compaction, reverts, model selection, missing usage, cache accounting, stale frames and optional RPC validation.

The default host test omits Token Usage. To repeat the combined check, set `TOKEN_USAGE_DIR` to a trusted, dependency-installed checkout or installed package directory (tested with 0.5.45). The session test also checks its sidebar title and the estimated breakdown. Set `CLICKABLE_TEST_THEME` to a dark-mode custom theme JSON file to test a different palette. The local combined check used a grayscale theme. The packaged Linux x86_64 check covers Context Details on both 2.5.0 and 2.5.1.

### Limits and manual checks

The plugin checks mouse input and host capabilities without filtering version strings. Repeat the suite for new releases because private host interfaces and prompt layout can change.

A PTY bypasses terminal application preferences. For each real terminal, record OS, architecture, OpenCode and terminal versions, any multiplexer and mouse settings. Check both themes, both buttons, text dragging, menu scrolling, dismissal and clipboard delivery. Check glow over the prompt, blank space and dialogs, then disable it and repeat label clicks.

VS Code's integrated terminal and iTerm2 may handle right clicks locally. Neither is certified or ruled out. Test press and release separately before attributing a missing menu to the plugin. Other platforms, terminal emulators and remote setups require their own verification.
