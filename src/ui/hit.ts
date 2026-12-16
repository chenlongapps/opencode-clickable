import type { Plugin } from "@opencode/plugin/tui"
import { cellOf, contextTarget, isPainted, locate, type Mouse } from "./host.ts"

export const commands = { agent: "agent.cycle", model: "model.list", variant: "variant.list" }
export type Kind = keyof typeof commands
const kinds = Object.keys(commands) as Kind[]

export function identify(c: Plugin.Context, x: number, y: number, target?: Mouse["target"],
  obscured?: (x: number, y: number, width: number) => boolean | undefined) {
  const { width, height } = c.renderer
  if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y) || x < 0 || y < 0 || x >= width || y >= height) return
  if (target) {
    const context = contextTarget(c, target, x, y)
    if (context) {
      const cell = cellOf(context, x, y)
      if (!cell) return
      const painted = isPainted(c, cell.n, x, y)
      if (!painted) return
      // Every cell in one block shares this key so a press and release can land
      // on different parts of the same target without replaying layout checks.
      return { kind: "context" as const, target, context, anchor: context.group, painted, key: JSON.stringify([
        context.sidebar, context.route, c.ui.model.current(), context.group.num, context.row.num,
        width, height, context.cells.map(({ n, x, y, width }) => [n.num, n.plainText, x, y, width]),
      ]) }
    }
  }
  const layout = locate(c, x, y)
  if (!layout) return
  const { targets, route, selection, editor, row, id } = layout
  for (const kind of kinds) {
    const n = targets[kind]
    if (!n || n.num !== id) continue
    let count = 0
    for (const command of c.keymap.commands()) if (command.id === commands[kind]) count++
    if (count !== 1) return
    // A fading popover can still cover the far end of a visible model label.
    // Defer the command until we can verify the complete painted label again.
    const painted = isPainted(c, n, x, y) || (obscured?.(n.screenX, y, n.width) && "busy")
    if (!painted) return
    return { kind, anchor: editor, painted, key: JSON.stringify([
      route, selection, editor.num, row.num, width, height, n.num, n.plainText, n.screenX, n.width, x, y,
    ]) }
  }
}
