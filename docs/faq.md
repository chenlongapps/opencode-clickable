# Frequently asked questions

**English** | [简体中文](faq.zh-CN.md) · [README](../README.md)

### How do I check my installation?

Run `opencode plugin add opencode-clickable@latest` and restart OpenCode. Check `/plugins` and look for one entry in `~/.config/opencode/cli.json` (under `$XDG_CONFIG_HOME` if set). Version `0.1.0` includes the TUI entry point. Replace any pin to the old `0.0.0-stage` placeholder.

### Can I load a checkout directly?

```bash
git clone https://github.com/chenlongapps/opencode-clickable.git
cd opencode-clickable
pwd
```

Use the [JSON installation](../README.md#other-installation-options) with a local URL. The global `cli.json` method loads the directory containing `package.json`. Keep the checkout in place. Use an absolute file URL, encode spaces as `%20` and merge into the existing `plugins` array. No build or dependency installation is needed. Check `/plugins` after restarting.

<a id="project"></a>

### How do I install in just one project?

Start in the plugin checkout with npm and a POSIX shell. Replace the destination path. This installs an offline snapshot. Skip the global configuration and repeat the pack and install steps when updating.

```bash
archive="$PWD/$(npm pack --silent)"
cd /path/to/project
npm install --prefix .opencode/local --offline --ignore-scripts --no-audit --no-fund "$archive"
mkdir -p .opencode/plugins
ln -s ../local/node_modules/opencode-clickable .opencode/plugins/opencode-clickable
```

Restart OpenCode in the destination project. Create the link only once.

<a id="uninstall"></a>

### How do I uninstall?

For the CLI or JSON method, remove only this plugin's entry from `plugins`. For the project installation above, run these commands in the destination project. Restart OpenCode after either change.

```bash
unlink .opencode/plugins/opencode-clickable
npm uninstall --prefix .opencode/local --offline --ignore-scripts --no-audit --no-fund opencode-clickable
```

### Why did a click do nothing?

Focus the prompt, close dialogs and click visible text without modifiers. Internal spaces count. Release on the same cell in under 1.5 seconds. A drag selects text and OpenTUI may interpret rapid clicks as selection. Try widening the window if a label is clipped.

With the default bindings, Ctrl+X then M opens the model picker and Shift+Tab cycles agents. The variant picker has no default binding. If the default reasoning level is hidden, try Ctrl+T on a model that supports variants.

### Why do I see my terminal's menu?

The VS Code integrated terminal, iTerm2 or an intermediate multiplexer may intercept mouse events. Check mouse reporting and right-click settings. A ring confirms the press alone. The menu also needs the release. Clear any text selection before trying again.

Tabs retain their own menu. The editor, messages, code and blank space have no plugin menu. Use the mouse to select items. Arrow navigation is unavailable. The check mark indicates the current choice. Resize, focus loss, navigation and unloading dismiss the menu.

### Why are some actions missing?

Recent models must be available at the current location. Hidden agents and subagents are excluded. Missing or ambiguous host services can hide actions. Copy uses the model ID without the provider prefix. Clipboard delivery depends on the host and terminal.

### Can I keep clicks without the animation?

Yes. See [Configuration](../README.md#configuration). Either `clickGlow: false` or the exact environment value `0` disables the effect. Remove both overrides and restart to restore it. Modified presses can still glow even though they do not trigger label actions. Glow also works over dialogs and blank space.
