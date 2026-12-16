import type { Plugin } from "@opencode/plugin/tui"
import { commands } from "./ui/hit.ts"
import { observe } from "./ui/mouse.ts"
import { clickGlow } from "./ui/click-glow.ts"
import { supportsMouse } from "./ui/mouse-events.ts"

export default {
  id: "opencode-clickable",
  setup(context) {
    if (!supportsMouse(context)) return
    let labels: (() => void) | undefined
    try { labels = observe(context, kind => context.keymap.dispatch(commands[kind])) }
    catch { /* Unsupported label host; glow can still run. */ }
    const glow = clickGlow(context)
    if (!glow) return labels
    return () => {
      try { labels?.() } finally { glow() }
    }
  },
} satisfies Plugin.Definition
