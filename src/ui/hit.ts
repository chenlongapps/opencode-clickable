import type { Plugin } from "@opencode/plugin/tui"
import { isPainted, locate } from "./host.ts"

export const commands = { agent: "agent.cycle", model: "model.list", variant: "variant.list" }
export type Kind = keyof typeof commands
const kinds = Object.keys(commands) as Kind[]

export function identify(c: Plugin.Context, x: number, y: number) {
  const { width, height } = c.renderer
  if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y) || x < 0 || y < 0 || x >= width || y >= height) return
  const layout = locate(c, x, y)
  if (!layout) return
  const { targets, route, selection, editor, row, id } = layout
  for (const kind of kinds) {
    const n = targets[kind]
    if (!n || n.num !== id) continue
    let count = 0
    for (const command of c.keymap.commands()) if (command.id === commands[kind]) count++
    if (count !== 1) return
    const painted = isPainted(c, n, x, y)
    if (!painted) return
    return { kind, editor, painted, key: JSON.stringify([
      route, selection, editor.num, row.num, width, height, n.num, n.plainText, n.screenX, n.width, x, y,
    ]) }
  }
}
