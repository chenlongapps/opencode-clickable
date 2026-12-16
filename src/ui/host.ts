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
  try {
    return frame(c).withResolvedChars(
      { addLineBreaks: false, cellLengths: true },
      (bytes, { width, height }, lengths) => width === c.renderer.width && height === c.renderer.height &&
        painted(bytes, width, height, lengths, n, x, y),
    ) === true
  } catch (error) {
    // A live frame can temporarily own the native output buffer.
    if (error instanceof Error && error.message.endsWith("OutputBusy")) return "busy"
    return false
  }
}

function supported(c: Context) {
  return /^2\.5\.(0|[1-9]\d*)$/.test(c.app.version) && c.renderer.useMouse === true
}

const popoverOwner = Symbol.for("opencode-clickable.popover")
const glowOwner = Symbol.for("opencode-clickable.glow")
interface Input {
  processSingleMouseEvent(event: Pick<Mouse, "type" | "button" | "x" | "y">): boolean
  renderOffset?: number
  [popoverOwner]?: () => void
  [glowOwner]?: () => void
}

// Blank space has no target and child handlers may stop bubbling. Observe
// the parsed event before OpenTUI adjusts split-footer coordinates in place.
export function subscribeGlow(c: Context, press: (x: number, y: number, button: 0 | 2) => void, cancel: () => void) {
  const r = c.renderer
  if (c.options?.clickGlow === false || process.env.OPENCODE_CLICKABLE_GLOW === "0" ||
      ![r.addPostProcessFn, r.removePostProcessFn, r.requestLive, r.dropLive, r.requestRender,
        r.nextRenderBuffer?.colorMatrix].every(fn => typeof fn === "function")) {
    const input = r as unknown as Input
    input[glowOwner]?.()
    return
  }
  return subscribePress(c, (x, y, button) => {
    if (button === 0 || button === 2) press(x, y, button)
  }, cancel, glowOwner)
}

export function subscribePress(c: Context, press: (x: number, y: number, button: number) => void,
  cancel: () => void, owner: typeof glowOwner | typeof popoverOwner = popoverOwner) {
  const r = c.renderer
  const input = r as unknown as Input
  input[owner]?.()
  if (!supported(c) || ![input.processSingleMouseEvent, r.on, r.off].every(fn => typeof fn === "function")) return
  const original = input.processSingleMouseEvent
  const own = Object.getOwnPropertyDescriptor(input, "processSingleMouseEvent")
  let active = true
  const listen: Input["processSingleMouseEvent"] = function (this: Input, event) {
    if (active && event.type === "down") {
      try {
        const y = event.y - (input.renderOffset ?? 0)
        if (Number.isInteger(event.x) && Number.isInteger(y) && event.x >= 0 && event.x < r.width &&
            y >= 0 && y < r.height) press(event.x, y, event.button)
      } catch { dispose() }
    }
    return original.call(this, event)
  }
  function dispose() {
    if (!active) return
    active = false
    cancel()
    try {
      if (input[owner] === dispose) delete input[owner]
      if (input.processSingleMouseEvent === listen) {
        if (own) Object.defineProperty(input, "processSingleMouseEvent", own)
        else Reflect.deleteProperty(input, "processSingleMouseEvent")
      }
      r.off("resize", cancel)
      r.off("blur", cancel)
    } catch { /* Renderer already destroyed. */ }
  }
  try {
    input[owner] = dispose
    input.processSingleMouseEvent = listen
    if (input.processSingleMouseEvent !== listen) return dispose()
    if (owner === glowOwner) r.on("resize", cancel)
    r.on("blur", cancel)
    return dispose
  } catch { dispose() }
}

export function subscribe(c: Context, receive: Listener, cancel: () => void, unload: () => void) {
  // Verified 2.5.0–1. Permit stable patches only with matching capabilities.
  if (!supported(c)) return
  const r = c.renderer
  const root = r.root as unknown as Root
  if (!("currentFocusedEditor" in r) || !("onMouse" in root) ||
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
    unload()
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
  id: string
  scrollBy?: unknown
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

// The native status text may include a separator and cost. Only the percentage
// cells are actionable. Text is used exclusively for hit verification.
export function contextTarget(c: Context, target: Mouse["target"], x?: number, y = target?.screenY) {
  const n = target as unknown as Node
  if (!n || n.height !== 1 || n.screenY !== y || !Number.isSafeInteger(n.num)) return
  const text = n.plainText
  if (!text ||
      !Number.isSafeInteger(n.width) || !Number.isSafeInteger(n.screenX) || n.width < text.length ||
      y === undefined) return
  const sidebar = /^(\d+%) used$/.exec(text)
  const footer = /^(?: · )?\d+(?:\.\d[KM])? \((\d+%)\)(?: · \$[\d,]+\.\d\d)?$/.exec(text)
  const percent = sidebar?.[1] ?? footer?.[1]
  if (!percent) return
  const start = n.screenX + text.indexOf(percent)
  if (start < 0 || start + percent.length > c.renderer.width || y < 0 || y >= c.renderer.height) return
  // During reflow, node coordinates can be newer than the renderer's hit grid.
  if (x !== undefined && (x < start || x >= start + percent.length || c.renderer.hitTest(x, y) !== n.num)) return
  const route = c.ui.router.current()
  if (route.type !== "session" || c.keymap.mode.current() !== "base") return
  const group = n.parent
  const row = group?.parent
  const container = row?.parent
  if (!container || !Number.isSafeInteger(group.num) || !Number.isSafeInteger(row.num)) return
  const parts = children(group)
  const siblings = children(row)
  if (sidebar) {
    const panel = container.parent
    const frame = panel?.parent?.parent
    if (!frame || y < container.screenY || y >= container.screenY + container.height ||
        parts[0]?.plainText !== "Context" || !/^[\p{Nd}\p{Zs}.,’٬]+ tokens$/u.test(parts[1]?.plainText ?? "") ||
        parts[2] !== n || parts[1].screenY !== y - 1 || parts[0].screenY !== y - 2 ||
        parts[0].screenX !== n.screenX || parts[1].screenX !== n.screenX || siblings[0] !== group ||
        typeof container.scrollBy !== "function" || children(panel)[1] !== container ||
        !children(frame).some(child => child.id === "session-pane")) return
  } else {
    const editor = c.renderer.currentFocusedEditor as unknown as Node
    if (!editor || editor.parent?.parent?.parent !== container || children(container).at(-1) !== row ||
        row.screenY !== y || row.height !== 1 || y < editor.screenY + editor.height ||
        siblings[1] !== group || parts.at(-1) !== n) return
  }
  let ancestor = n
  for (let depth = 0; depth < 32; depth++) {
    if (!ancestor?.visible || ancestor.isDestroyed) return
    if (ancestor === (c.renderer.root as unknown as Node)) {
      return { n, route, group, row, sidebar: !!sidebar, x: start, y, width: percent.length }
    }
    ancestor = ancestor.parent
  }
}
