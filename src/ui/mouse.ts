import type { Plugin } from "@opencode/plugin/tui"
import type { Frame } from "../core/frame.ts"
import { identify, type Kind } from "./hit.ts"

type Context = Plugin.Context

type Mouse = {
  type: string
  button: number
  x: number
  y: number
  isDragging?: boolean
  modifiers: Record<string, boolean>
}
type Listener = (this: unknown, event: Mouse) => void
export type Log = (data: object) => void

// Shared across separately evaluated copies during hot reload.
const owner = Symbol.for("opencode-clickable.mouse")
interface Root {
  _mouseListener: Listener | null
  onMouse: Listener | undefined
  [owner]?: () => void
}

function compatible(c: Context) {
  if (c.app.version !== "2.5.1") return
  const r = c.renderer
  const root = r.root as unknown as Root
  if (!("onMouse" in root) || (root._mouseListener !== null && typeof root._mouseListener !== "function")) return
  if (![c.ui.router.current, c.ui.model.current, c.keymap.mode.current, c.keymap.commands,
    c.keymap.dispatch, c.data.location.model.list, c.data.location.agent.list,
    r.hitTest, (r.currentRenderBuffer as unknown as Frame).withResolvedChars].every(fn => typeof fn === "function")) return
  return root
}

export function observe(c: Context, click: (kind: Kind) => void, log?: Log) {
  const report = (data: object) => {
    try { log?.(data) } catch { /* Diagnostics are optional. */ }
  }
  let rollback: (() => void) | undefined
  try {
    const root = compatible(c)
    if (!root) return
    root[owner]?.()
    const previous = root._mouseListener
    let active = true
    let press: ReturnType<typeof identify>
    let since = 0
    const listener: Listener = function (e) {
      try {
        previous?.call(this, e)
        if (!active) return
        const { type, button, x, y, isDragging } = e
        if (type === "over") return
        const before = press
        press = undefined
        if (type !== "down" && type !== "up") return
        // OpenTUI sets isDragging even on an ordinary release.
        const ordinary = button === 0 && !Object.values(e.modifiers).some(Boolean)
        const hit = ordinary && (type === "down" || before) ? identify(c, x, y) : undefined
        if (type === "down") {
          press = hit
          since = performance.now()
        }
        const accepted = type === "up" && hit && before?.key === hit.key && performance.now() - since < 1500
        if (log) report({ type, button, x, y, isDragging, hit: hit?.kind, accepted: !!accepted })
        if (accepted && active) click(hit.kind)
      } catch {
        press = undefined
        report({ type: "error" })
      }
    }
    const dispose = () => {
      if (!active) return
      active = false
      press = undefined
      try {
        if (root[owner] === dispose) delete root[owner]
        if (root._mouseListener === listener) root.onMouse = previous ?? undefined
        report({ type: "dispose", restored: root._mouseListener === previous })
      } catch { report({ type: "error" }) }
    }
    rollback = dispose
    root[owner] = dispose
    root.onMouse = listener
    if (root._mouseListener !== listener) return dispose()
    report({ type: "install", version: c.app.version, chained: !!previous })
    return dispose
  } catch {
    rollback?.()
    report({ type: "error" })
    return
  }
}
