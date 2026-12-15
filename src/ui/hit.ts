import type { Plugin } from "@opencode/plugin/tui"
import { painted, type Frame, type Label } from "../core/frame.ts"

type Context = Plugin.Context
export const commands = { agent: "agent.cycle", model: "model.list", variant: "variant.cycle" }
export type Kind = keyof typeof commands

// Experimental adapter for 2.5.1 / 0.9.13. No public PromptMetadataRow ref exists.
interface Node extends Label {
  num: number
  screenY: number
  height: number
  visible: boolean
  isDestroyed: boolean
  parent: Node
  getChildren(): Node[]
}
const children = (n: Node) => n.getChildren().filter((v) => v.visible && !v.isDestroyed)

function matches(label: string, name: string) {
  return label === name || (label.length > 1 && label.endsWith("…") && name.startsWith(label.slice(0, -1)))
}

function focusedRow(c: Context) {
  const route = c.ui.router.current()
  const selection = c.ui.model.current()
  const editor = c.renderer.currentFocusedEditor as unknown as Node
  if (!editor?.parent || !selection || !editor.parent.visible || editor.parent.isDestroyed) return
  if ((route.type !== "home" && route.type !== "session") || c.keymap.mode.current() !== "base") return
  if (!Number.isSafeInteger(editor.num) || !Number.isSafeInteger(editor.screenY) || !(editor.height > 0)) return
  const models = c.data.location.model
    .list(c.location)
    ?.filter((m) => m.id === selection.modelID && m.providerID === selection.providerID)
  if (models?.length !== 1) return
  const info = models[0]
  const siblings = children(editor.parent)
  const index = siblings.indexOf(editor)
  if (siblings.lastIndexOf(editor) !== index || index < 0 || index !== siblings.length - 2) return
  const rows = children(siblings[index + 1])
  if (rows.length !== 1) return
  const row = rows[0]
  if (!Number.isSafeInteger(row.num) || row.height !== 1 || row.screenY < editor.screenY + editor.height) return
  return { route, selection, editor, row, info }
}

function locate(c: Context) {
  const prompt = focusedRow(c)
  if (!prompt) return
  const { route, selection, editor, row, info } = prompt
  const parts = children(row)
  const group = parts.pop()
  if (!group || group.plainText) return
  const labels = children(group)
  const heading = parts
  const nodes = [...heading, ...labels]
  if (nodes.some(n => !n.plainText || n.height !== 1 || n.screenY !== row.screenY ||
      !Number.isSafeInteger(n.screenX) || !Number.isSafeInteger(n.num) || !Number.isSafeInteger(n.width) || n.width <= 0)) return
  if (new Set(nodes.map(n => n.num)).size !== nodes.length) return
  if (nodes.some((n, i) => i > 0 && n.screenX < nodes[i-1].screenX + nodes[i-1].width)) return
  const agent = heading[0]
  if (heading.length > 2 || (heading[1] && heading[1].plainText !== "auto")) return
  if (
    agent &&
    c.data.location.agent
      .list(c.location)
      ?.filter((a) => a.id.toLowerCase() === agent.plainText?.toLowerCase()).length !== 1
  )
    return
  if (agent && labels[0]?.plainText !== "·") return
  const model = labels[agent ? 1 : 0]
  if (!model?.plainText || !matches(model.plainText, info.name)) return
  const rest = labels.slice(agent ? 2 : 1)
  const dot = rest.findIndex((v) => v.plainText === "·")
  const variant = dot >= 0 ? rest[dot + 1] : undefined
  if (rest.filter(n => n.plainText === "·").length > 1) return
  if (selection.variant) {
    if (dot < 0 || dot > 1 || rest.length > dot + 3 || variant?.plainText !== selection.variant) return
  } else if (dot >= 0 || rest.length > 2) return
  const targets = { agent, model, variant }
  const reachable = c.keymap
    .commands()
    .map((v) => v.id)
    .filter((id) => Object.values(commands).includes(id!))
  return { route, selection, editor, row, targets, reachable, labels }
}

export function identify(c: Context, x: number, y: number) {
  if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y)) return
  if (x < 0 || y < 0 || !(x < c.renderer.width && y < c.renderer.height)) return
  const layout = locate(c)
  if (!layout || layout.row.screenY !== y) return
  const { targets, reachable, route, selection, editor } = layout
  const id = c.renderer.hitTest(x, y)
  for (const kind of Object.keys(targets) as Kind[]) {
    const n = targets[kind]
    if (!n || id !== n.num || y !== n.screenY || n.height !== 1 || x < n.screenX || x >= n.screenX + n.width)
      continue
    if (
      reachable.filter(id => id === commands[kind]).length !== 1 ||
      painted(c.renderer.currentRenderBuffer as unknown as Frame, n, x, y) !== true
    )
      return
    return { kind, key: JSON.stringify([
      route, selection, editor.num, layout.row.num, c.renderer.width, c.renderer.height,
      n.num, n.plainText, n.screenX, n.width, x, y,
    ]) }
  }
}
