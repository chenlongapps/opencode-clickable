<h1 align="center">opencode-clickable</h1>

<p align="center">Click context percentages, model, reasoning level and agent labels in the OpenCode terminal.</p>

<p align="center">
  <a href="https://www.npmjs.com/package/opencode-clickable" target="_blank" rel="noopener noreferrer"><img alt="npm" src="https://img.shields.io/npm/v/opencode-clickable?style=flat-square&logo=npm" /></a>
  <a href="https://www.npmjs.com/package/opencode-clickable" target="_blank" rel="noopener noreferrer"><img alt="npm monthly downloads" src="https://img.shields.io/npm/dm/opencode-clickable?style=flat-square" /></a>
  <a href="https://github.com/chenlongapps/opencode-clickable/actions/workflows/ci.yml" target="_blank" rel="noopener noreferrer"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/chenlongapps/opencode-clickable/ci.yml?style=flat-square&branch=main&label=ci" /></a>
  <a href="https://github.com/chenlongapps/opencode-clickable/blob/main/LICENSE" target="_blank" rel="noopener noreferrer"><img alt="MIT License" src="https://img.shields.io/badge/license-MIT-yellow?style=flat-square" /></a>
</p>

<p align="center">
  <strong>English</strong> | <a href="https://github.com/chenlongapps/opencode-clickable/blob/main/README.zh-CN.md">简体中文</a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/chenlongapps/opencode-clickable/main/assets/demo-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/chenlongapps/opencode-clickable/main/assets/demo-light.svg">
  <img alt="OpenCode demo showing context usage and breakdown, model, reasoning level and agent switching, right-click menus and Soft Glow" src="https://raw.githubusercontent.com/chenlongapps/opencode-clickable/main/assets/demo-light.svg" width="100%">
</picture>

### Installation

Enable mouse input in OpenCode and use a terminal that forwards mouse events. The plugin checks host capabilities at runtime without restricting OpenCode versions.

```bash
opencode plugin add opencode-clickable@latest
```

Restart OpenCode. The command adds the plugin to your global `cli.json`.

### Overview

**opencode-clickable** adds mouse controls to the labels below the prompt on the home and session screens. OpenCode keeps its native layout, styling and keyboard shortcuts.

### Features

- **Context Details** opens from the usage amount below the prompt or the Context block in the session sidebar.
- **Clickable Labels** open native pickers or cycle agents with a left click.
- **Native-style Context Menus** put relevant actions under each label.
- **Soft Glow** shows a soft spot for left presses and a hollow ring for right presses anywhere in the terminal UI.
- **Theme-aware Rendering** matches menus and glows to the active OpenCode theme.
- **Preserved Keyboard Shortcuts** let you keep using the keyboard and dragging to select text.
- **Lightweight and Private** with no third-party runtime dependencies or telemetry.

---

### Quick start

Press and release on the same visible character cell without holding modifier keys.

| Label | Left click | Right click |
| --- | --- | --- |
| Context usage | Open Context Details | Native behavior |
| Model | Open the model picker | Switch models, copy the raw model ID or choose an available recent model |
| Reasoning level | Open the variant picker | Choose Default or a level the model offers |
| Agent | Cycle agents | Choose a visible primary agent, including custom agents |

Hover and left-click to select. Scroll long menus with the wheel. Click outside, right-click inside, or press Esc or Ctrl+C to close.

### Context Details

Click the token amount, digits or `%` in the native footer status, or any line of the Context block in the sidebar. Separators and cost stay inactive. The popover opens above the footer or beside the sidebar. Click the same block again, press Esc, type or click outside to close it. Outside clicks still reach their targets. Scroll inside the popover to see more on small screens.

**Context Details** shows the percentage used, token count and context limit with a usage bar. It follows the latest eligible assistant report, including reasoning and cache reads and writes. Switching models leaves the previous report in place until the new model reports usage. The limit comes from the reporting model’s runtime catalog entry. The automatic compaction threshold is separate. Native cache and subagent cost labels stay outside the click target. If OpenCode hides the percentage, the plugin adds no substitute.

With [opencode-token-usage](https://github.com/chenlongapps/opencode-token-usage) installed, the popover also asks the OpenCode server for the latest request estimate. **Breakdown · Estimated** uses the six estimated counts as its own total. The stacked bar and legend share solid theme colors, using distinct shades on monochrome themes. Missing, stale or mismatched snapshots hide this section. Clickable registers no capture hook.

Use the wheel, arrows, Page Up/Down or Home/End to scroll. Press Esc to close.

### Configuration

Soft Glow is **on by default**. Disable it for one launch without affecting label clicks.

```bash
OPENCODE_CLICKABLE_GLOW=0 opencode
```

For a persistent setting, add `export OPENCODE_CLICKABLE_GLOW=0` to your shell profile or replace this plugin’s string in the `cli.json` array `plugins` with this entry.

```json
{
  "package": "opencode-clickable@latest",
  "options": { "clickGlow": false }
}
```

### Other installation options

**JSON** — Merge this entry into `~/.config/opencode/cli.json` (or `$XDG_CONFIG_HOME/opencode/cli.json`) and restart OpenCode.

```json
{
  "plugins": ["opencode-clickable@latest"]
}
```

- **Local source** — [Clone the repository](https://github.com/chenlongapps/opencode-clickable) and replace the package string with `"file:///absolute/path/to/opencode-clickable"`. Keep the checkout in place.
- **One project** — Follow the [offline npm archive instructions](https://github.com/chenlongapps/opencode-clickable/blob/main/docs/faq.md#project) to link a local copy under `.opencode/plugins/`.
- **Uninstall** — Remove the JSON entry or [unlink and uninstall the project copy](https://github.com/chenlongapps/opencode-clickable/blob/main/docs/faq.md#uninstall), then restart. Keep only one installation active.

### Compatibility

- Tested with OpenCode **2.5.0 and 2.5.1** on macOS arm64 and Linux arm64 (container). OpenCode **2.6.0** and **2.7.0** were tested on macOS arm64 with OpenTUI 0.9.18. Changes to host APIs or layout can affect individual features.
- The popover was tested on macOS arm64 with 2.5.1, 2.6.0 and 2.7.0. It requires the native footer or sidebar layout and host support for OpenTUI and Solid.
- Both press and release must reach OpenCode. The VS Code integrated terminal and iTerm2 may intercept right clicks for their own menus, depending on settings. Neither has been verified here.
- Private API changes may disable labels, individual menu actions or glow. Other platforms and terminal combinations remain unverified.

### Development

Use Node.js 26.4+, npm, Python 3.11+ and the OpenCode binary you want to test. Run from the checkout.

```bash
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

### Documentation

- [FAQ](https://github.com/chenlongapps/opencode-clickable/blob/main/docs/faq.md)
- [Architecture](https://github.com/chenlongapps/opencode-clickable/blob/main/docs/architecture.md)
- [Compatibility verification](https://github.com/chenlongapps/opencode-clickable/blob/main/docs/verification.md)
- [Release guide](https://github.com/chenlongapps/opencode-clickable/blob/main/docs/releasing.md)
- [OpenCode CLI plugins](https://opencode.ai/docs/cli/plugins) · [TUI plugin API](https://opencode.ai/docs/build/plugins/cli/)

### Disclaimer

This is an independent community plugin. The OpenCode team does not develop, maintain or endorse it.

### License

[MIT](LICENSE)
