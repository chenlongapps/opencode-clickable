# opencode-clickable

Click OpenCode’s existing prompt labels in a mouse-enabled terminal. The plugin leaves the layout and keyboard bindings intact.

[简体中文](README.zh-CN.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/demo-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="assets/demo-light.svg">
  <img alt="Switch models, reasoning levels and agents in OpenCode with left clicks and context menus. Solid and ring-shaped glows show each press." src="assets/demo-light.svg" width="100%">
</picture>

| Left click | Native command | Default shortcut |
| --- | --- | --- |
| Model | `model.list` opens the picker | Ctrl+X then M |
| Reasoning variant | `variant.list` opens the variant picker | Unbound |
| Agent | `agent.cycle` switches agent | Shift+Tab |

Click visible text without modifiers. If the default variant is hidden, use Ctrl+T on a model with variants. Dragging still selects text. OpenTUI may treat rapid clicks as text selection.

## Context menus

Right-click and release on the same cell of a visible prompt label. Internal spaces count. The terminal must forward both events. Tabs keep their own menu. The prompt editor, messages, code and blank space have no plugin menu.

| Right click | Actions |
| --- | --- |
| Model | Open the native picker, copy the raw model ID, or select a recent model available in this location |
| Reasoning variant | Choose Default or any variant reported by the model |
| Agent | Select a visible primary agent directly, including custom agents |

A check marks the current choice. Hover and left-click to select, or scroll longer lists. Click outside, right-click the menu, or press Esc or Ctrl+C to close. Like the native tab menu, this menu has no arrow-key navigation. Resize, blur, route changes and unloading dismiss it.

The [2.5.1 tab menu](https://github.com/anomalyco/opencode/blob/v2.5.1/packages/tui/src/component/session-tabs.tsx) is internal. The plugin uses the same OpenTUI boxes, scrolling, theme tokens and terminal-cell sizing. It dispatches `model.list` and uses the public variant API. For recent models, agent selection and clipboard access, `menu-host.ts` checks the Solid context of the host keymap layer for unique compatible services. Missing or ambiguous services hide the affected actions. Clipboard delivery depends on the host and terminal.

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

## Soft Glow

Left presses create a soft spot and right presses create a ring with a transparent center, including in blank space, the prompt and dialogs. Both tint only the background, expand from 2 to 5 columns and fade over 500 ms. The glow follows the current theme’s text color, adjusting brightness for low contrast. Modified presses also show feedback. Right-click feedback requires the terminal to forward the press to OpenTUI.

Soft Glow is on by default. To disable it for one launch while keeping clickable labels, run `OPENCODE_CLICKABLE_GLOW=0 opencode`. For a persistent setting, export that variable in your shell profile. Hosts that pass plugin options can also set `clickGlow` to `false`.

## Compatibility

Tested with OpenCode 2.5.0 and 2.5.1 on macOS arm64 and Linux arm64 (container). Other stable 2.5 patches must pass the same capability and layout checks. Other release lines and prereleases stay inactive. The minimum is a support boundary. Earlier releases were not tested.

The [TUI API](https://opencode.ai/docs/build/plugins/cli/) provides lifecycle, routing, model state and command dispatch. OpenTUI exposes `currentFocusedEditor`, `hitTest`, `currentRenderBuffer` and the `onMouse` setter. The adapter relies on implementation details that may change.

- It reads private `_mouseListener` to chain and restore the previous handler. A later replacement takes priority.
- It recognizes the private `PromptMetadataRow` by the focused editor’s siblings, visible labels and model data.
- Private `withResolvedChars` supplies byte lengths for wide and combining characters. Frame cost grows with terminal size.
- Soft Glow observes OpenTUI 0.9.13’s private `processSingleMouseEvent` because some presses never reach the root. It accounts for `renderOffset` and passes each event through once. Missing input or post-processing capabilities disable the effect independently.

`src/ui/click-glow.ts` applies a sparse Gaussian mask to background colors only. It uses terminal pixel dimensions when available and assumes cells twice as tall as wide otherwise. The latest 32 presses share one live render request. Each fades independently, even at the same position. Overlapping weights use screen blending with a combined tint strength of at most 25%. The mask updates at up to 60 FPS. Blur, resize and unload cancel the animation.

Both press and release must match the same painted label, location, editor, route and command within 1.5 seconds. Dialogs, stale frames, ambiguous layouts and clipped text may leave labels inactive. A truncated model must show a matching prefix and ellipsis.

## Development

npm ships TypeScript directly through `./tui` → `src/tui.ts`. There is no build, dist directory or lifecycle compilation. Menus load OpenTUI and Solid from the host at runtime. The plugin has zero third-party runtime dependencies, network calls, telemetry, polling or log files.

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

Keep private access in `src/ui/host.ts` and `src/ui/menu-host.ts`, gestures in `mouse.ts`, hit checks in `hit.ts`, decoding in `src/core/frame.ts` and dispatch in the entry point. Update the archive allowlist in `scripts/check-package.mjs` when adding runtime files. TypeScript only checks types. Node loads an extracted package by self-reference. The PTY suite installs the tarball in isolated homes and checks actual terminal output on home and session screens.

CI packs once and checks the same SHA-256 on each host. Configure [npm Trusted Publishing](https://docs.npmjs.com/trusted-publishers/) for `release.yml`. Manually run Release on main with the exact new stable package version. It reruns CI and publishes only the verified archive.

[MIT](LICENSE)
