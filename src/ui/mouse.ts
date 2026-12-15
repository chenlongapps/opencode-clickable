import type { Plugin } from "@opencode/plugin/tui"
import { subscribe, type Mouse } from "./host.ts"
import { identify, type Kind } from "./hit.ts"

export function observe(c: Plugin.Context, click: (kind: Kind) => void) {
  let press: ReturnType<typeof identify>
  let since = 0
  function cancel() {
    press = undefined
  }
  function receive(e: Mouse) {
    if (e.type === "over") return
    const before = press
    cancel()
    try {
      const { type, button, x, y, modifiers } = e
      if (type !== "down" && type !== "up") return
      if (button !== 0 || e.defaultPrevented || e.propagationStopped || Object.values(modifiers).some(Boolean)) return
      // OpenTUI can mark a normal release as dragging. Actual drag events cancel above.
      if (type === "down") {
        since = performance.now()
        press = identify(c, x, y)
      } else if (before && performance.now() - since < 1500) {
        const after = identify(c, x, y)
        if (after?.editor === before.editor && after?.key === before.key) click(before.kind)
      }
    } catch { /* Ignore stale host objects and unavailable commands. */ }
  }
  try {
    return subscribe(c, receive, cancel)
  } catch {
    return
  }
}
