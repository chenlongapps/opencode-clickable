# Architecture

[README](../README.md) · [Verification](verification.md)

### Entry point and ownership

The package exports `./tui` directly from [src/tui.ts](../src/tui.ts). TypeScript checks types only. There is no build, dist directory or lifecycle compilation. The plugin collects no telemetry and creates no polling loop or log files. Context Details can read one optional RPC on the connected OpenCode server. Menus load OpenTUI and Solid from the host at runtime.

The [TUI API](https://opencode.ai/docs/build/plugins/cli/) supplies lifecycle, routes, model state and command dispatch. Keep private integration in [host.ts](../src/ui/host.ts), [mouse-events.ts](../src/ui/mouse-events.ts) and [menu-host.ts](../src/ui/menu-host.ts). Setup requires `renderer.useMouse === true`. Label observation and Soft Glow check their own host capabilities independently of the OpenCode version.

### From mouse event to command

1. OpenTUI exposes the root's `onMouse` setter. The adapter reads private `_mouseListener` to call the previous handler first. Consumed events, modifiers and drag gestures do not trigger actions. An active text selection also blocks context menus.
2. [mouse.ts](../src/ui/mouse.ts) records the button, hit and time on press. Release must match in under 1.5 seconds. [hit.ts](../src/ui/hit.ts) checks the cell, target anchor, route, model selection, screen dimensions, row, label geometry and unique command on both edges.
3. The host exposes no reference to its private `PromptMetadataRow`. The adapter inspects visible siblings of `currentFocusedEditor` in base mode on home and session routes. It cross-checks `hitTest`, node bounds, model and agent data. A truncated model needs a matching nonempty prefix and trailing ellipsis. Dialogs, overlapping nodes and ambiguous layouts can prevent a hit.
4. [frame.ts](../src/core/frame.ts) compares the label with the actual `currentRenderBuffer`. Private `withResolvedChars` supplies UTF-8 byte lengths while the native buffer is leased. Zero-length continuation cells belong to the preceding glyph. This preserves wide and combining characters. Internal spaces count, separators and outer padding do not. Only the intersected label is decoded, but computing its byte offset costs more on larger frames.
5. Stale or clipped text fails validation. A busy frame on release permits two further checks 12 ms apart without replaying input. The entry point dispatches `model.list`, `variant.list` or `agent.cycle` for left clicks. Right clicks request a menu.

### Context Details

The same root listener passes the mouse target to [host.ts](../src/ui/host.ts) for left clicks. The session footer status is the last text child of the usage group on the focused prompt’s bottom row. Its live-status separator, cost, cache percentage and subagent cost can share the text node; the token amount and percentage inside it are actionable. The sidebar has a separate path through the session frame, panel, scroll box and first Context section. Its heading, token line and percentage align vertically; all three rows share one target while the percentage row stays the popover anchor. This path works without editor focus. Both paths check visible ancestors, native renderable bounds, hit ID and the painted text. Anchoring separately from the hit region keeps the popover stationary as the target widens. No screen text supplies statistics.

[The popover controller](../src/ui/popover.ts) tracks one percentage and revalidates the session, mode and node after import and on rendered frames. It shares the parsed press observer with Soft Glow, including when glow is disabled. Outside presses close the view before OpenTUI dispatches the original event once. Only Escape is consumed. The editor keeps its focus.

[The view](../src/ui/context-view.ts) mounts an absolute, non-focusable scroll box below the menu layer. A Solid root owns the report and RPC. Closing disposes the root and removes the box immediately. When the renderer allows a buffer copy, the final cells fade for 100 ms without a hit target.

[context.ts](../src/core/context.ts) follows [OpenCode 2.5.1 contextUsage](https://github.com/anomalyco/opencode/blob/v2.5.1/packages/tui/src/util/session.ts), [2.6.0 contextUsage](https://github.com/anomalyco/opencode/blob/v2.6.0/packages/tui/src/util/session.ts) and the unchanged [2.7.0 contextUsage](https://github.com/anomalyco/opencode/blob/v2.7.0/packages/tui/src/util/session.ts), along with the client’s `lastAssistantWithUsage`. It walks the reactive session message list backwards before the revert boundary and stops at a completed compaction. An unloaded boundary, incomplete report, explicit zero total or unknown limit leaves usage unavailable. The reporting model supplies the limit at the session location. Input, output, reasoning, cache read and cache write count once. Percentages retain overages and remaining capacity stops at zero.

While mounted, a change in the report refreshes `opencode-token-usage.context.latest` with the session ID, location and a two-second abort deadline. There is no session-tree fetch or capture hook. The [source RPC](https://github.com/chenlongapps/opencode-token-usage/blob/main/src/services/context/context-rpc.ts) exposes no request ID. Capture may precede assistant creation, so the previous message time (completion for an assistant) and the report’s completion or first token bound the snapshot. Both times come from the server. Missing bounds, mismatched provider/model, invalid counts and empty totals suppress estimates. Each share divides by the sum of the six estimates. Cleanup aborts outstanding work and ignores late replies.

### Context menus

The [OpenCode 2.5.1 tab menu](https://github.com/anomalyco/opencode/blob/v2.5.1/packages/tui/src/component/session-tabs.tsx) is internal. [menu-view.ts](../src/ui/menu-view.ts) uses themed OpenTUI boxes, a scroll box and text renderables. Bun's string width gives terminal-cell sizing. Missing rendering or keymap capabilities can disable menus while left clicks continue to work.

[actions.ts](../src/ui/actions.ts) dispatches `model.list` and uses the public variant list and setter. Default clears the override. To find recent models, primary agents and clipboard support, the menu adapter inspects symbol-keyed data descriptors on the keymap layer's Solid owner context. It accepts only unique service shapes, without relying on symbol order or invoking arbitrary getters. Catalog mismatches or missing services omit affected actions. Clipboard delivery still depends on the terminal.

[menu.ts](../src/ui/menu.ts) pushes a temporary keymap mode for Escape and Ctrl+C. A Solid computation monitors route, model, agent, editor, theme and mode. Selection rechecks the snapshot and closes the menu before running the action. Cleanup disposes the computation, pops the mode and removes the view.

### Soft Glow

Some presses never bubble to the root. The parsed-press manager wraps the private OpenTUI 0.9.13 and 0.9.18 `processSingleMouseEvent` once per renderer, regardless of whether Context Details, Soft Glow or both currently subscribe. It observes before the host mutates coordinates, subtracts `renderOffset` without changing the event, invokes dismissal before glow, and passes the original receiver, arguments, return and exceptions through unchanged. The root's hit-tested path stays separate: it handles native targets, drag/selection, cancellation and modifier guards, while the parsed path observes a physical press even on a blank cell. Modified presses still produce glow, as before; observation does not consume them. Missing input or post-processing hooks disable only the dependent feature. `options.clickGlow === false` or `OPENCODE_CLICKABLE_GLOW=0` removes only the glow subscription.

[click-glow.ts](../src/ui/click-glow.ts) applies a sparse Gaussian mask to backgrounds only. Left presses produce spots and right presses produce transparent-centered rings. The tint follows theme text with brightness adjustment for low contrast. Terminal pixel dimensions determine aspect ratio, falling back to cells twice as tall as wide.

Up to 32 recent presses share one live render request. Each radius expands from 2 to 5 columns and fades over 500 ms, even for repeated presses in one cell. Screen blending combines overlapping weights with at most 25% tint. The mask updates at most 60 times per second.

### Cleanup and fallback

Blur and resize cancel pending gestures and close menus. Blur dismisses Details, while its view keeps its resize/reflow behavior; both reset glow. The two mouse paths release their resources on unload or renderer destruction. The parsed manager is weakly keyed by renderer and shared across reloads. Subscriptions use independent feature identities, so a stale disposer cannot cancel a replacement. Each dispatch snapshots its members: additions wait until the next event and removals take effect immediately. A failing observer is removed without interrupting the other observer or the host.

The manager restores the exact original property descriptor (or removes its own override for an inherited method) only when it still owns the method. If a newer third-party wrapper chained ours, the dormant wrapper only forwards when unsubscribed and is reused on reload without moving the third-party wrapper. A replacement that does not chain necessarily cuts off parsed observation; the plugin does not overwrite it or try to infer its internals. Private API changes can suppress individual actions or disable an entire interaction path.
