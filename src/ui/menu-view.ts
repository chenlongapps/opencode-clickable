import type { Plugin } from "@opencode/plugin/tui"
import type { Action } from "./actions.ts"
import type { MenuHost } from "./menu-host.ts"
import type { Mouse } from "./host.ts"

export function bounds(width: number, height: number, x: number, y: number, lengths: number[]) {
  const w = Math.min(width, lengths.reduce((max, n) => Math.max(max, Math.min(50, n + 2)), 20))
  const h = Math.min(height, lengths.length)
  return { width: w, height: h, left: Math.max(0, Math.min(x, width - w)), top: Math.max(0, Math.min(y + 1, height - h)) }
}

function consume(e: Mouse) {
  e.preventDefault()
  e.stopPropagation()
}

export function renderMenu(c: Plugin.Context, host: MenuHost, actions: Action[], x: number, y: number,
  close: () => void, select: (action: Action) => void) {
  const { BoxRenderable, ScrollBoxRenderable, TextRenderable } = host.core
  const r = c.renderer
  const theme = c.theme
  const raised = theme.background.raised
  if (!raised.base || !raised.high || !theme.text.base || !theme.text.muted) return
  const rect = bounds(r.width, r.height, x, y, actions.map(a => host.stringWidth(a.title)))
  let pressed: Action | undefined
  const overlay = new BoxRenderable(r, {
    position: "absolute", left: 0, top: 0, width: r.width, height: r.height, zIndex: 2500,
    onMouseDown(e) { consume(e); close() },
    onMouseUp: consume,
  })
  const destroy = () => overlay.destroyRecursively()
  try {
    const list = new ScrollBoxRenderable(r, {
      position: "absolute", ...rect, scrollX: false, scrollbarOptions: { visible: false },
      backgroundColor: raised.base,
      onMouseDown(e) { consume(e); if (e.button === 2) close() },
    })
    overlay.add(list)
    for (const action of actions) {
      const row = new BoxRenderable(r, {
        width: "100%", paddingLeft: 1, paddingRight: 1, height: 1, flexShrink: 0,
        onMouseOver() { if (action.run) row.backgroundColor = raised.high },
        onMouseOut() {
          row.backgroundColor = undefined
          if (pressed === action) pressed = undefined
        },
        onMouseDown(e) {
          pressed = e.button === 0 && !Object.values(e.modifiers).some(Boolean) ? action : undefined
        },
        onMouseDrag() { pressed = undefined },
        onMouseUp(e) {
          consume(e)
          const match = pressed === action
          pressed = undefined
          if (match && action.run && e.button === 0 && !Object.values(e.modifiers).some(Boolean)) select(action)
        },
      })
      list.add(row)
      row.add(new TextRenderable(r, { content: action.title, fg: action.run ? theme.text.base : theme.text.muted,
        selectable: false, truncate: true }))
    }
    r.root.add(overlay)
    return destroy
  } catch {
    destroy()
  }
}
