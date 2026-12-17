import plugin from "opencode-clickable/tui"
import { appendFileSync } from "node:fs"

export default {
  id: "clickable-test-peer",
  setup(c) {
    appendFileSync("events", "setup\n")
    const root = c.renderer.root
    const previous = root._mouseListener
    function peer(event) {
      previous?.call(this, event)
      if (event.type === "down") appendFileSync("events", "down\n")
    }
    root.onMouse = peer
    let cleanup
    const control = (data) => {
      if (data === "=") {
        const selection = c.renderer.getSelection()
        appendFileSync("events", `selection ${JSON.stringify({
          active: !!selection?.isActive,
          dragging: !!selection?.isDragging,
          text: selection?.getSelectedText?.() ?? "",
        })}\n`)
        return true
      }
      if (data === "?") {
        const selection = c.renderer.getSelection()
        if (selection?.getSelectedText()) appendFileSync("events", "selected\n")
        return true
      }
      if (data === "~") {
        const current = c.ui.router.current().sessionID
        const sessionID = current === process.env.SECOND_SESSION ? process.env.FIRST_SESSION : process.env.SECOND_SESSION
        c.ui.router.navigate({ type: "session", sessionID })
        return true
      }
      if (data === "@") {
        const stale = plugin.setup(c)
        cleanup = plugin.setup(c)
        stale()
        return true
      }
      if (data === "!") {
        cleanup()
        appendFileSync("events", root._mouseListener === peer ? "restored\n" : "failed\n")
        return true
      }
      return false
    }
    c.renderer.prependInputHandler(control)
    return () => {
      cleanup?.()
      c.renderer.removeInputHandler(control)
      if (root._mouseListener === peer) root.onMouse = previous ?? undefined
    }
  },
}
