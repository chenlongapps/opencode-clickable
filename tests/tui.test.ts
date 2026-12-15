import assert from "node:assert/strict"
import test from "node:test"
import type { Plugin } from "@opencode/plugin/tui"
import plugin from "../src/tui.ts"

function host(version = "2.5.1") {
  const listeners = new Map<string, () => void>()
  let frames = 0
  const dispatched: string[] = []
  const native: string[] = []
  type Event = { type: string; button: number; x: number; y: number; modifiers: object }
  const previous = (event: Event) => { native.push(event.type) }
  const root = {
    _mouseListener: previous,
    set onMouse(listener: typeof previous) { this._mouseListener = listener },
  }
  const send = (type: string, x: number) => root._mouseListener({ type, button: 0, x, y: 1, modifiers: {} })
  const node = (num: number, screenX = 0, plainText = "") => ({
    num, screenX, plainText, visible: true, screenY: 1, height: 1, width: plainText.length,
  })
  const agent = node(1, 0, "Build")
  const labels = [node(2, 6, "·"), node(3, 8, "GPT"), node(4, 12, "·"), node(5, 14, "high")]
  const group = { ...node(6), getChildren: () => labels }
  const row = { ...node(7), getChildren: () => [agent, group] }
  const wrapper = { ...node(8), getChildren: () => [row] }
  const parent = { ...node(9), getChildren: (): object[] => [editor, wrapper] }
  const editor = { ...node(10), screenY: 0, parent }
  const line = "Build · GPT · high"
  const cells = " ".repeat(line.length) + line
  const frame = {
    withResolvedChars(_: unknown, read: (bytes: Uint8Array, size: object, lengths: Uint8Array) => boolean) {
      frames++
      return read(Buffer.from(cells), { width: line.length, height: 2 }, Uint8Array.from(cells, c => Buffer.byteLength(c)))
    },
  }
  const context = {
    app: { version },
    renderer: {
      useMouse: true,
      on: (name: string, fn: () => void) => listeners.set(name, fn),
      off: (name: string) => listeners.delete(name),
      root, width: line.length, height: 2, currentFocusedEditor: editor, currentRenderBuffer: frame,
      hitTest: (x: number) => [agent, ...labels].find(n => n.screenX === x)?.num,
    },
    ui: {
      router: { current: () => ({ type: "home" }) },
      model: { current: () => ({ modelID: "gpt", providerID: "test", variant: "high" }) },
    },
    data: { location: {
      agent: { list: () => [{ id: "build" }] },
      model: { list: () => [{ id: "gpt", providerID: "test", name: "GPT" }] },
    } },
    keymap: {
      mode: { current: () => "base" },
      commands: () => ["agent.cycle", "model.list", "variant.cycle", "variant.list"].map(id => ({ id })),
      dispatch: (id: string) => dispatched.push(id),
    },
  } as unknown as Plugin.Context
  return { context, root, previous, send, dispatched, native, listeners, frames: () => frames, labels }
}

test("clicks dispatch native commands only for matching press and release", () => {
  const { context, send, dispatched } = host()
  const dispose = plugin.setup(context)
  for (const x of [0, 8, 14, 6]) {
    send("down", x)
    send("up", x)
  }
  send("down", 8)
  send("up", 14)
  send("down", 8)
  send("drag", 8)
  send("up", 8)
  assert.deepEqual(dispatched, ["agent.cycle", "model.list", "variant.list"])
  dispose?.()
})

test("reload chains the original listener once and restores it on cleanup", () => {
  const { context, root, previous, send, dispatched, native } = host()
  const first = plugin.setup(context)
  const second = plugin.setup(context)
  first?.()
  send("down", 8)
  send("up", 8)
  assert.deepEqual(native, ["down", "up"])
  assert.deepEqual(dispatched, ["model.list"])
  second?.()
  assert.equal(root._mouseListener, previous)
})

test("unsupported hosts keep their original mouse listener", () => {
  const { context, root, previous } = host("2.4.9")
  assert.equal(plugin.setup(context), undefined)
  assert.equal(root._mouseListener, previous)
})

test("patch releases still need the same capabilities", () => {
  for (const version of ["2.5.0", "2.5.99"]) {
    const h = host(version)
    const dispose = plugin.setup(h.context)
    h.send("down", 8)
    h.send("up", 8)
    assert.deepEqual(h.dispatched, ["model.list"])
    dispose?.()
    assert.equal(h.listeners.size, 0)
  }
  for (const version of ["2.5.1-beta", "2.6.0", "3.0.0", "unknown"]) {
    assert.equal(plugin.setup(host(version).context), undefined)
  }
  for (const missing of [{ useMouse: false }, { hitTest: null }, { currentRenderBuffer: {} }]) {
    const h = host()
    Object.assign(h.context.renderer, missing)
    assert.equal(plugin.setup(h.context), undefined)
    assert.equal(h.root._mouseListener, h.previous)
  }
})

test("motion, modifiers, other buttons, whitespace and mismatched hit IDs skip frame reads", () => {
  const h = host()
  plugin.setup(h.context)
  for (const change of [{ button: 1 }, { button: 2 }, { modifiers: { ctrl: true } },
    { modifiers: { alt: true } }, { modifiers: { shift: true } }, { y: 0 }, { x: 6 }, { x: 7 }]) {
    for (const type of ["down", "up"]) h.root._mouseListener({ type, button: 0, modifiers: {}, x: 8, y: 1, ...change })
  }
  for (let i = 0; i < 1000; i++) h.send("move", 8)
  Object.assign(h.context.renderer, { hitTest: () => 1 })
  h.send("down", 8)
  assert.equal(h.frames(), 0)
  assert.deepEqual(h.dispatched, [])
})

test("resize, blur, route, mode, focus, ambiguous layout and command changes invalidate a press", () => {
  for (const reason of ["resize", "blur", "session", "modal", "focus", "layout", "commands"]) {
    const h = host()
    plugin.setup(h.context)
    let id = "one"
    Object.assign(h.context.ui.router, { current: () => ({ type: "session", sessionID: id }) })
    h.send("down", 8)
    assert.equal(h.frames(), 1)
    if (reason === "session") id = "two"
    if (reason === "modal") Object.assign(h.context.keymap.mode, { current: () => "dialog" })
    if (reason === "focus") Object.assign(h.context.renderer, { currentFocusedEditor: null })
    if (reason === "layout") h.labels.push(h.labels[0])
    if (reason === "commands") Object.assign(h.context.keymap, { commands: () => [] })
    h.listeners.get(reason)?.()
    h.send("up", 8)
    assert.deepEqual(h.dispatched, [], reason)
  }
})

test("a later handler survives cleanup and rapid releases cannot replay a click", () => {
  const h = host()
  const dispose = plugin.setup(h.context)
  for (let i = 0; i < 2; i++) {
    h.send("down", 14)
    h.send("up", 14)
    h.send("up", 14)
  }
  assert.deepEqual(h.dispatched, ["variant.list", "variant.list"])
  const later = () => {}
  h.root.onMouse = later
  dispose?.()
  assert.equal(h.root._mouseListener, later)
})
