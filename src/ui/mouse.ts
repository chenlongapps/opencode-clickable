import type { Plugin } from "@opencode/plugin/tui"
import { subscribe, type Mouse } from "./host.ts"
import { contextMenu } from "./menu.ts"
import { popover } from "./popover.ts"
import { identify, type Kind } from "./hit.ts"

type Hit = NonNullable<ReturnType<typeof identify>>

export function observe(c: Plugin.Context, click: (kind: Kind) => void) {
  const details = popover(c)
  const menu = contextMenu(c)
  let press: { hit: Hit; button: number; since: number } | undefined
  let pending: ReturnType<typeof setTimeout> | undefined
  function cancel() {
    press = undefined
    clearTimeout(pending)
    pending = undefined
  }
  function reset() { cancel(); menu.close() }
  function allowed(button: number) {
    if (button === 0) return true
    if (button !== 2 || !menu.ready()) return false
    const selection = c.renderer.getSelection()
    return !selection?.isDragging && !(selection?.isActive && selection.getSelectedText())
  }
  function release(hit: Hit, button: number, x: number, y: number, target: Mouse["target"], retries = 2) {
    const after = identify(c, x, y, button === 0 ? target : null, details.obscured)
    if (after?.anchor !== hit.anchor || after.key !== hit.key) return
    if (after.painted === "busy") {
      // Recheck the complete hit once the frame drains. Never replay input.
      const fading = details.obscured(0, y, c.renderer.width)
      if (retries) pending = setTimeout(() => {
        try { if (allowed(button)) release(hit, button, x, y, target, retries - 1) } catch { cancel() }
      }, fading ? 135 : 12)
      return
    }
    if (after.kind === "context") details.toggle(after.target, after.context)
    else if (button === 0) click(after.kind)
    else menu.open(after.kind, x, y)
  }
  function receive(e: Mouse) {
    if (e.type === "over") return
    if (e.type === "out" && e.button === 0 && !e.isDragging) return
    const before = press
    cancel()
    try {
      const { type, button, x, y, target, modifiers } = e
      if (type !== "down" && type !== "up") return
      if (e.defaultPrevented || e.propagationStopped || Object.values(modifiers).some(Boolean) || !allowed(button)) return
      // OpenTUI can mark a normal left release as dragging. Actual drag events cancel above.
      if (type === "down") {
        const hit = identify(c, x, y, button === 0 ? target : null, details.obscured)
        if (hit) press = { hit, button, since: performance.now() }
      } else if (before?.button === button && performance.now() - before.since < 1500) {
        release(before.hit, button, x, y, target)
      }
    } catch { /* Ignore stale host objects and unavailable commands. */ }
  }
  try {
    const stop = subscribe(c, receive, reset, () => {
      cancel()
      try { menu.dispose() } finally { details.dispose() }
    })
    if (stop) return stop
  } catch { /* Unsupported host. */ }
  try { menu.dispose() } finally { details.dispose() }
}
