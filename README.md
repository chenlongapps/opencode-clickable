# opencode-clickable

Click OpenCode’s existing prompt labels in a mouse-enabled terminal. The plugin leaves the layout and keyboard bindings intact.

[简体中文](README.zh-CN.md)

| Left click | Native command | Default shortcut |
| --- | --- | --- |
| Model | `model.list` opens the picker | Ctrl+X then M |
| Reasoning variant | `variant.cycle` cycles depth | Ctrl+T |
| Agent | `agent.cycle` switches agent | Shift+Tab |

Click visible text without modifiers. If the default variant is hidden, use Ctrl+T on a model with variants. Dragging still selects text. OpenTUI may treat rapid clicks as text selection.

## Install in a project

Use OpenCode **2.5.0 or later in the 2.5 series** with mouse input enabled. Start in this checkout with npm available. Replace the project path below. This installs a local archive without contacting a registry.

```sh
archive="$PWD/$(npm pack --silent)"
cd /path/to/project
npm install --prefix .opencode/local --offline --ignore-scripts --no-audit --no-fund "$archive"
mkdir -p .opencode/plugins
ln -s ../local/node_modules/opencode-clickable .opencode/plugins/opencode-clickable
```

Restart OpenCode in that project. Keep only one installation. To uninstall, run these commands in the project and restart OpenCode.

```sh
unlink .opencode/plugins/opencode-clickable
npm uninstall --prefix .opencode/local --offline --ignore-scripts --no-audit --no-fund opencode-clickable
```

## Compatibility

Tested with OpenCode 2.5.0 and 2.5.1 on macOS arm64 and Linux arm64 (container). Other stable 2.5 patches must pass the same capability and layout checks. Other release lines and prereleases stay inactive. The minimum is a support boundary. Earlier releases were not tested.

The [TUI API](https://opencode.ai/docs/build/plugins/cli/) provides lifecycle, routing, model state and command dispatch. OpenTUI exposes `currentFocusedEditor`, `hitTest`, `currentRenderBuffer` and the `onMouse` setter. The adapter relies on three implementation details that may change.

- It reads private `_mouseListener` to chain and restore the previous handler. A later replacement takes priority.
- It recognizes the private `PromptMetadataRow` by the focused editor’s siblings, visible labels and model data.
- Private `withResolvedChars` supplies byte lengths for wide and combining characters. Frame cost grows with terminal size.

Both press and release must match the same painted label, location, editor, route and command within 1.5 seconds. Dialogs, stale frames, ambiguous layouts and clipped text may leave labels inactive. A truncated model must show a matching prefix and ellipsis.

## Development

npm ships TypeScript directly through `./tui` → `src/tui.ts`. There is no build, dist directory or lifecycle compilation. Host imports are type-only. The plugin has zero third-party runtime dependencies, network calls, telemetry, polling or log files.

Use Node 26.4+, npm, Python 3.11+ and an OpenCode 2 binary. Run from the checkout.

```sh
npm ci --ignore-scripts
npm run check
npm test
archive=$(npm pack --silent)
npm run check:package -- "$archive"
python3 -m venv .lab/venv
. .lab/venv/bin/activate
python3 -m pip install pyte==0.8.2
OPENCODE_BIN=/absolute/path/to/opencode npm run test:host -- "$archive"
```

Keep private access in `src/ui/host.ts`, gestures in `mouse.ts`, hit checks in `hit.ts`, decoding in `src/core/frame.ts` and dispatch in the entry point. Update the archive allowlist in `scripts/check-package.mjs` when adding runtime files. TypeScript only checks types. Node loads an extracted package by self-reference. The PTY suite installs the tarball in isolated homes and checks actual terminal output on home and session screens.

CI packs once and checks the same SHA-256 on each host. Configure [npm Trusted Publishing](https://docs.npmjs.com/trusted-publishers/) for `release.yml`. Manually run Release on main with the exact new stable package version. It reruns CI and publishes only the verified archive.

[MIT](LICENSE)
