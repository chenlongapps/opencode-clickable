import type { Plugin } from "@opencode/plugin/tui"
import { commands } from "./ui/hit.ts"
import { observe } from "./ui/mouse.ts"

export default {
  id: "opencode-clickable",
  setup(context) {
    return observe(context, (kind) => context.keymap.dispatch(commands[kind]))
  },
} satisfies Plugin.Definition
