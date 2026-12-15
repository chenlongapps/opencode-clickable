import assert from "node:assert/strict"
import test from "node:test"
import type { Plugin } from "@opencode/plugin/tui"
import type { Frame } from "../src/core/frame.ts"
import plugin from "../src/tui.ts"

function host(version = "2.5.1") {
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
  const frame: Frame = {
    withResolvedChars(_, read) {
      return read(Buffer.from(cells), { width: line.length, height: 2 }, Uint8Array.from(cells, c => Buffer.byteLength(c)))
    },
  }
  const context = {
    app: { version },
    renderer: {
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
      commands: () => ["agent.cycle", "model.list", "variant.cycle"].map(id => ({ id })),
      dispatch: (id: string) => dispatched.push(id),
    },
  } as unknown as Plugin.Context
  return { context, root, previous, send, dispatched, native }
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
  assert.deepEqual(dispatched, ["agent.cycle", "model.list", "variant.cycle"])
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
  const { context, root, previous } = host("2.5.0")
  assert.equal(plugin.setup(context), undefined)
  assert.equal(root._mouseListener, previous)
})
