# opencode-clickable

Make OpenCode's native TUI clickable.

Switch models, cycle reasoning variants, and change agents directly from the original prompt metadata — without adding any UI.

[简体中文](README.zh-CN.md)

| Left-click the visible text | Native action | Default keyboard shortcut |
| --- | --- | --- |
| Model | Open the model picker | Ctrl+X then M |
| Reasoning variant | Cycle variants | Ctrl+T |
| Agent | Cycle agents | Shift+Tab |

Use an unmodified left click in a mouse-enabled terminal. Dragging still selects text. All native shortcuts remain available. When the default variant has no visible label, use Ctrl+T to show a supported variant first.

## Install

Tested with **OpenCode 2.5.1 on macOS arm64**. Other versions stay inactive. OpenCode must have mouse support enabled.

For a local build, run these commands from the source directory. The last command installs only into this checkout's test directory.

```sh
npm ci --ignore-scripts
npm pack --pack-destination .
npm install --prefix .local-install --cache .npm-cache --offline --ignore-scripts --no-audit --no-fund ./opencode-clickable-0.1.0.tgz
```

Merge the **absolute path** to `.local-install/node_modules/opencode-clickable` into the `plugins` array of your OpenCode **cli.json**. Alternatively use a directory relative to that config file. For example, if installed alongside the config:

```json
{ "plugins": ["./node_modules/opencode-clickable"] }
```

After publication, use `"opencode-clickable@0.1.0"` in the array instead of the directory. Only use one entry. Restart OpenCode. No plugin settings are needed. See [CLI plugins](https://opencode.ai/docs/cli/plugins).

To uninstall, remove that entry and restart. For the local build, also run:

```sh
npm uninstall --prefix .local-install --cache .npm-cache --offline --ignore-scripts --no-audit --no-fund opencode-clickable
```

## Compatibility and limits

The [TUI plugin API](https://opencode.ai/docs/build/plugins/cli/) provides setup, cleanup, model and route state, and reachable commands. The plugin exports only `./tui`. All host imports are type-only. It has no runtime dependencies, telemetry, network requests, polling or log files.

**Experimental integration.** The focused editor's neighboring render tree, root mouse listener and private OpenTUI frame reader can change. The plugin checks the layout, hit ID and painted cells on press and release. Ambiguous targets, unavailable commands, modal dialogs, whitespace, providers and clipped labels may yield no action. Resolving a frame costs more in larger terminals. A later plugin replacing the mouse listener can prevent clicks. Cleanup preserves that replacement.

## Development

The plugin entry point is `src/tui.ts`. Frame decoding lives in `src/core/`, and `src/ui/` handles OpenCode layout detection and mouse events. Tests in `tests/` use a simulated host.

Use Node.js 26.4+ for the OpenTUI development dependency, and npm.

```sh
npm ci --ignore-scripts
npm test
npm run check
npm run build
npm run check:package
```

`npm pack` builds the plugin first. `npm run check:package` runs `scripts/check-package.mjs` to verify the archive contents and load the compiled entry point in a temporary directory. When adding runtime modules, update the `files` list in `package.json`.

## License

[MIT](LICENSE)
