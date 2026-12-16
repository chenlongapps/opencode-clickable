# Architecture

[README](../README.md) · [Verification](verification.md)

### Entry point and ownership

The package exports `./tui` directly from [src/tui.ts](../src/tui.ts). TypeScript checks types only. There is no build, dist directory or lifecycle compilation. The plugin makes no network requests, collects no telemetry and creates no polling loop or log files. Menus load OpenTUI and Solid from the host at runtime.

The [TUI API](https://opencode.ai/docs/build/plugins/cli/) supplies lifecycle, routes, model state and command dispatch. Keep private integration in [host.ts](../src/ui/host.ts) and [menu-host.ts](../src/ui/menu-host.ts). Setup starts label observation and Soft Glow independently. Both require a stable 2.5.x version string and `renderer.useMouse === true`.

### From mouse event to command

1. OpenTUI exposes the root's `onMouse` setter. The adapter reads private `_mouseListener` to call the previous handler first. Consumed events, modifiers and drag gestures do not trigger actions. An active text selection also blocks context menus.
2. [mouse.ts](../src/ui/mouse.ts) records the button, hit and time on press. Release must match in under 1.5 seconds. [hit.ts](../src/ui/hit.ts) checks the cell, editor, route, model selection, screen dimensions, row, label geometry and unique command on both edges.
3. The host exposes no reference to its private `PromptMetadataRow`. The adapter inspects visible siblings of `currentFocusedEditor` in base mode on home and session routes. It cross-checks `hitTest`, node bounds, model and agent data. A truncated model needs a matching nonempty prefix and trailing ellipsis. Dialogs, overlapping nodes and ambiguous layouts can prevent a hit.
4. [frame.ts](../src/core/frame.ts) compares the label with the actual `currentRenderBuffer`. Private `withResolvedChars` supplies UTF-8 byte lengths while the native buffer is leased. Zero-length continuation cells belong to the preceding glyph. This preserves wide and combining characters. Internal spaces count, separators and outer padding do not. Only the intersected label is decoded, but computing its byte offset costs more on larger frames.
5. Stale or clipped text fails validation. A busy frame on release permits two further checks 12 ms apart without replaying input. The entry point dispatches `model.list`, `variant.list` or `agent.cycle` for left clicks. Right clicks request a menu.

### Context menus

The [OpenCode 2.5.1 tab menu](https://github.com/anomalyco/opencode/blob/v2.5.1/packages/tui/src/component/session-tabs.tsx) is internal. [menu-view.ts](../src/ui/menu-view.ts) uses themed OpenTUI boxes, a scroll box and text renderables. Bun's string width gives terminal-cell sizing. Missing rendering or keymap capabilities can disable menus while left clicks continue to work.

[actions.ts](../src/ui/actions.ts) dispatches `model.list` and uses the public variant list and setter. Default clears the override. To find recent models, primary agents and clipboard support, the menu adapter inspects symbol-keyed data descriptors on the keymap layer's Solid owner context. It accepts only unique service shapes, without relying on symbol order or invoking arbitrary getters. Catalog mismatches or missing services omit affected actions. Clipboard delivery still depends on the terminal.

[menu.ts](../src/ui/menu.ts) pushes a temporary keymap mode for Escape and Ctrl+C. A Solid computation monitors route, model, agent, editor, theme and mode. Selection rechecks the snapshot and closes the menu before running the action. Cleanup disposes the computation, pops the mode and removes the view.

### Soft Glow

Some presses never bubble to the root. The adapter wraps OpenTUI 0.9.13's private `processSingleMouseEvent`, accounts for `renderOffset` and forwards each event exactly once. Missing input or post-processing hooks disable the effect independently. Either `options.clickGlow === false` or `OPENCODE_CLICKABLE_GLOW=0` skips the hook.

[click-glow.ts](../src/ui/click-glow.ts) applies a sparse Gaussian mask to backgrounds only. Left presses produce spots and right presses produce transparent-centered rings. The tint follows theme text with brightness adjustment for low contrast. Terminal pixel dimensions determine aspect ratio, falling back to cells twice as tall as wide.

Up to 32 recent presses share one live render request. Each radius expands from 2 to 5 columns and fades over 500 ms, even for repeated presses in one cell. Screen blending combines overlapping weights with at most 25% tint. The mask updates at most 60 times per second.

### Cleanup and fallback

Blur and resize cancel pending gestures and animation and dismiss the menu. Unloading also releases subscriptions and render resources. Ownership markers retire earlier instances on repeated setup. Restoration checks that the plugin still owns the installed handler so a later replacement wins. Private API changes can suppress individual actions or disable an entire interaction path.
