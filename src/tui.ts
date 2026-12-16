import type { Plugin } from "@opencode/plugin/tui"
import { commands } from "./ui/hit.ts"
import { observe } from "./ui/mouse.ts"
import { clickGlow } from "./ui/click-glow.ts"

export default {
  id: "opencode-clickable",
  setup(context) {
    const labels = observe(context, kind => context.keymap.dispatch(commands[kind]))
    const glow = clickGlow(context)
    if (!glow) return labels
    return () => {
      try { labels?.() } finally { glow() }
    }
  },
} satisfies Plugin.Definition
