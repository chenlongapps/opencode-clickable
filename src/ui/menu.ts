import type { Plugin } from "@opencode/plugin/tui"
import type { Kind } from "./hit.ts"
import { menus } from "./actions.ts"
import { menuHost, mode, type MenuHost } from "./menu-host.ts"
import { renderMenu } from "./menu-view.ts"

export function contextMenu(c: Plugin.Context) {
  let host: MenuHost | undefined
  let disposed = false
  let cleanup: (() => void) | undefined
  function close() {
    const release = cleanup
    cleanup = undefined
    try { release?.() } catch { /* The renderer may already be destroyed. */ }
  }
  void menuHost(c, close, () => disposed).then(value => { host = value }).catch(() => {})
  function open(kind: Kind, x: number, y: number) {
    if (!host || disposed || cleanup) return
    const services = host.services()
    const actions = menus[kind](c, services)
    if (!actions.some(a => a.run)) return
    const snapshot = () => JSON.stringify([c.ui.router.current(), c.ui.model.current(), services.agents?.current()])
    const initial = snapshot()
    const editor = c.renderer.currentFocusedEditor
    const theme = c.theme
    const current = () => initial === snapshot() && theme === c.theme && editor === c.renderer.currentFocusedEditor &&
      c.keymap.mode.current() === mode
    const destroy = renderMenu(c, host, actions, x, y, close, action => {
      try {
        const valid = cleanup && current()
        close()
        if (valid) action.run?.()
      } catch { close() }
    })
    if (!destroy) return
    const { solid } = host
    cleanup = destroy
    try {
      const pop = c.keymap.mode.push(mode)
      const unmount = () => { try { pop() } finally { destroy() } }
      cleanup = unmount
      solid.createRoot(dispose => {
        cleanup = () => { try { dispose() } finally { unmount() } }
        solid.createComputed(() => {
          try { if (!current()) close() } catch { close() }
        })
      })
    } catch { close() }
  }
  return { open, close, ready: () => !!host && !disposed && !cleanup,
    dispose() { disposed = true; close() } }
}
