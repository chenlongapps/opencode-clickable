import type { Plugin } from "@opencode/plugin/tui"
import type { ScrollBoxRenderable } from "@opentui/core"
import { cellOf, contextTarget, isPainted, type Mouse } from "./host.ts"
import { subscribePress } from "./mouse-events.ts"

type Anchor = NonNullable<ReturnType<typeof contextTarget>>
type Point = Pick<Anchor, "x" | "y" | "width" | "sidebar">

export function placement(cols: number, lines: number, a: Point, rows: number, preferredWidth: number) {
  const above = a.y - 1
  const below = lines - a.y - 2
  const left = a.x - 1
  const right = cols - a.x - a.width - 1
  const side = (a.sidebar && Math.max(left, right) >= 30) || Math.max(above, below) < 2
  const before = side ? left >= preferredWidth || left >= right : above >= rows || above >= below
  const width = Math.min(preferredWidth, cols, side ? Math.max(left, right) : cols)
  const height = Math.min(rows, lines, side ? lines : Math.max(above, below))
  if (width < 1 || height < 1) return
  return {
    width, height,
    left: side ? (before ? left - width : a.x + a.width + 1) : Math.max(0, Math.min(cols - width, a.x + a.width - width)),
    top: side ? Math.min(lines - height, a.y) : before ? above - height : a.y + 2,
    dx: side ? before ? 1 : -1 : 0, dy: side ? 0 : before ? 1 : -1,
  }
}

export function segments(values: number[], width: number) {
  // Largest remainders keep the bar full without reserving cells for tiny shares.
  const total = values.reduce((sum, value) => sum + value, 0)
  const quotas = values.map(value => value / total * width)
  const sizes = quotas.map(Math.floor)
  const left = width - sizes.reduce((sum, size) => sum + size, 0)
  const order = quotas.map((quota, i) => ({ i, remainder: quota - sizes[i] }))
    .sort((a, b) => b.remainder - a.remainder)
  for (const { i } of order.slice(0, left)) sizes[i]++
  return sizes
}

export function popover(c: Plugin.Context) {
  let active: Anchor | undefined
  let dismissed: { left: number; right: number; top: number; bottom: number; until: number } | undefined
  function obscured(x: number, y: number, width: number) {
    return dismissed && performance.now() < dismissed.until && y >= dismissed.top && y < dismissed.bottom &&
      x < dismissed.right && x + width > dismissed.left
  }
  let view: ScrollBoxRenderable | undefined
  let release: ((animate: boolean) => void) | undefined
  let exit: (() => void) | undefined
  let stop: (() => void) | undefined
  function type(key: { name: string; preventDefault(): void; stopPropagation(): void }) {
    if (key.name === "escape") { key.preventDefault(); key.stopPropagation() }
    close(true)
  }
  function paste() { close(true) }
  function close(animate = false) {
    const anchor = active
    const box = view
    const unsubscribe = stop
    const finishExit = exit
    const destroy = release
    active = undefined
    view = undefined
    stop = undefined
    exit = undefined
    release = undefined
    if (anchor) {
      try { c.renderer.keyInput.off("keypress", type) } catch { /* Renderer gone. */ }
      try { c.renderer.keyInput.off("paste", paste) } catch { /* Renderer gone. */ }
    }
    if (box && animate) {
      dismissed = { left: box.screenX, right: box.screenX + box.width, top: box.screenY,
        bottom: box.screenY + box.height, until: performance.now() + 130 }
    }
    try { unsubscribe?.() } finally {
      try { finishExit?.() } finally { destroy?.(animate) }
    }
  }
  function press(x: number, y: number, button: number) {
    if (view && x >= view.screenX && x < view.screenX + view.width &&
        y >= view.screenY && y < view.screenY + view.height) return
    // Any painted cell in the active block keeps the view open for the root
    // listener to toggle it, even when the second press lands on another part.
    const cell = active && button === 0 ? cellOf(active, x, y) : undefined
    if (cell && isPainted(c, cell.n, x, y)) return
    close(true)
  }
  function toggle(target: Mouse["target"], anchor: Anchor) {
    // The shared percentage node identifies the block regardless of the cell.
    if (active?.n === anchor.n) return close(true)
    close()
    const keys = c.renderer.keyInput
    if (!keys?.prependListener || !keys.off || !c.theme?.surface || !c.data.session?.message?.list) return
    active = anchor
    try {
      keys.prependListener("keypress", type)
      keys.prependListener("paste", paste)
      stop = subscribePress(c, press, () => { if (active === anchor) close() })
      if (!stop) return close()
    } catch { return close() }
    void import("./context-view.ts").then(({ mount }) => {
      if (active !== anchor) return
      const locate = () => {
        const next = contextTarget(c, target)
        if (!next || next.route.sessionID !== anchor.route.sessionID || next.sidebar !== anchor.sidebar) return
        Object.assign(anchor, next)
        return anchor
      }
      if (!locate()) return close()
      const mounted = mount(c, anchor.route.sessionID, locate, close)
      view = mounted.view
      release = animate => { exit = mounted.destroy(animate) }
    }).catch(() => { if (active === anchor) close() })
  }
  return { toggle, obscured, dispose: () => close() }
}
