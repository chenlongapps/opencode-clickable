import type { Plugin } from "@opencode/plugin/tui"
import { painted, type Label } from "../core/frame.ts"

type Context = Plugin.Context

// OpenTUI has a public setter but no getter. Preserve the listener across reloads.
const owner = Symbol.for("opencode-clickable.mouse")
export type Mouse = import("@opentui/core").MouseEvent
type Listener = (this: unknown, event: Mouse) => void
interface Root {
  _mouseListener: Listener | null
  onMouse: Listener | undefined
  [owner]?: () => void
}

interface Frame {
  withResolvedChars(
    options: { addLineBreaks: false; cellLengths: true },
    read: (bytes: Uint8Array, size: { width: number; height: number }, lengths: Uint8Array) => boolean,
  ): boolean
}

function frame(c: Context) {
  return c.renderer.currentRenderBuffer as unknown as Frame
}

export function isPainted(c: Context, n: Label, x: number, y: number) {
  return frame(c).withResolvedChars(
    { addLineBreaks: false, cellLengths: true },
    (bytes, { width, height }, lengths) => width === c.renderer.width && height === c.renderer.height &&
      painted(bytes, width, height, lengths, n, x, y),
  ) === true
}

export function subscribe(c: Context, receive: Listener, cancel: () => void) {
  // Verified 2.5.0–1. Permit stable patches only with matching capabilities.
  if (!/^2\.5\.(0|[1-9]\d*)$/.test(c.app.version)) return
  const r = c.renderer
  const root = r.root as unknown as Root
  if (r.useMouse !== true || !("currentFocusedEditor" in r) || !("onMouse" in root) ||
      (root._mouseListener !== null && typeof root._mouseListener !== "function")) return
  if (![c.ui.router.current, c.ui.model.current, c.keymap.mode.current, c.keymap.commands,
    c.keymap.dispatch, c.data.location.model.list, c.data.location.agent.list,
    r.on, r.off, r.hitTest, frame(c).withResolvedChars].every(fn => typeof fn === "function")) return

  root[owner]?.()
  const previous = root._mouseListener
  let active = true
  const listener: Listener = function (event) {
    previous?.call(this, event)
    if (active) receive(event)
  }
  function dispose() {
    if (!active) return
    active = false
    cancel()
    try {
      r.off("resize", cancel)
      r.off("blur", cancel)
      if (root[owner] === dispose) delete root[owner]
      if (root._mouseListener === listener) root.onMouse = previous ?? undefined
    } catch { /* Renderer already destroyed. */ }
  }
  try {
    root[owner] = dispose
    root.onMouse = listener
    if (root._mouseListener !== listener) return dispose()
    r.on("resize", cancel)
    r.on("blur", cancel)
    return dispose
  } catch {
    dispose()
  }
}

// OpenCode does not expose a PromptMetadataRow ref. Validate its private shape
// on each edge, using public OpenTUI geometry, children and hit testing.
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

export function locate(c: Context, x: number, y: number) {
  const editor = c.renderer.currentFocusedEditor as unknown as Node
  if (!editor?.parent || y < editor.screenY + editor.height || !editor.parent.visible || editor.parent.isDestroyed) return
  if (!Number.isSafeInteger(editor.num) || !Number.isSafeInteger(editor.screenY) || !(editor.height > 0)) return
  const siblings = children(editor.parent)
  const index = siblings.indexOf(editor)
  if (siblings.lastIndexOf(editor) !== index || index < 0 || index !== siblings.length - 2) return
  const rows = children(siblings[index + 1])
  if (rows.length !== 1) return
  const row = rows[0]
  if (!Number.isSafeInteger(row.num) || row.height !== 1 || row.screenY < editor.screenY + editor.height) return
  if (row.screenY !== y || c.keymap.mode.current() !== "base") return
  const route = c.ui.router.current()
  if (route.type !== "home" && route.type !== "session") return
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
  const id = c.renderer.hitTest(x, y)
  if (!nodes.some(n => n.num === id && x >= n.screenX && x < n.screenX + n.width)) return
  const selection = c.ui.model.current()
  if (!selection) return
  const models = c.data.location.model.list(c.location)
    ?.filter(m => m.id === selection.modelID && m.providerID === selection.providerID)
  if (models?.length !== 1) return
  const info = models[0]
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
  return { route, selection, editor, row, targets, id }
}
