import assert from "node:assert/strict"
import test from "node:test"
import type { Plugin } from "@opencode/plugin/tui"
import { menus } from "../src/ui/actions.ts"
import type { MenuHost } from "../src/ui/menu-host.ts"
import { bounds, renderMenu } from "../src/ui/menu-view.ts"
import { services } from "../src/ui/menu-host.ts"

test("native size limits, edge clamping and scroll viewport", () => {
  assert.deepEqual(bounds(100, 40, 3, 4, [1, 8]), { left: 3, top: 5, width: 20, height: 2 })
  assert.deepEqual(bounds(80, 28, 79, 27, [60, 1]), { left: 30, top: 26, width: 50, height: 2 })
  assert.deepEqual(bounds(12, 2, 7, 1, [22, 9, 2]), { left: 0, top: 0, width: 12, height: 2 })
})

function fixture() {
  const calls: unknown[] = []
  const current = { providerID: "p", modelID: "one", variant: "deep thought" }
  const other = { providerID: "q", modelID: "two" }
  const agents = [{ id: "build" }, { id: "my agent" }]
  const local = {
    agent: { list: () => agents, current: () => agents[1], set: (id: string) => calls.push(id), move() {}, color() {} },
    model: {
      selection: () => current, recent: () => [other, { providerID: "p", modelID: "gone" }],
      set: (...args: unknown[]) => calls.push(args), favorite() {}, cycle() {},
    },
    permission: {}, session: {},
  }
  const clip = { read() {}, dispose() {}, async write(value: string) { calls.push(value) } }
  const context = {
    keymap: { dispatch: (name: string) => calls.push(name) },
    ui: {
      toast: { show() {} },
      model: { current: () => current, variant: {
        list: () => ["default", "deep thought", "ultra"], set: (id?: string) => calls.push(id),
      } },
    },
    data: { location: {
      agent: { list: () => [...agents, { id: "secret", hidden: true }, { id: "worker", mode: "subagent" }] },
      model: { list: () => [{ id: "two", providerID: "q", name: "Two" }] },
    } },
  } as unknown as Plugin.Context
  const host = services({ [Symbol()]: local, [Symbol()]: clip })
  return { calls, context, other, host, local, clip }
}

test("only unique compatible services enable private operations", () => {
  const { context, local, clip } = fixture()
  const host = services({ [Symbol()]: local, [Symbol()]: local, [Symbol()]: clip, [Symbol()]: clip })
  assert.deepEqual(menus.agent(context, host), [])
  assert.deepEqual(menus.model(context, host).map(a => a.title), ["Switch model"])
  assert.equal(menus.variant(context, host).length, 3)
})

test("model command, clipboard ID and catalog-filtered recent selection", () => {
  const { context, host, calls, other } = fixture()
  const actions = menus.model(context, host)
  assert.deepEqual(actions.map(a => a.title), ["Switch model", "Copy model ID", "Recent models", "Two · q"])
  for (const action of actions) action.run?.()
  assert.deepEqual(calls, ["model.list", "one", [other, { recent: true }]])
})

test("dynamic variants and visible primary agents select directly", () => {
  const { context, host, calls } = fixture()
  const variants = menus.variant(context, host)
  assert.deepEqual(variants.map(a => a.title), ["Default", "✓ deep thought", "ultra"])
  const agents = menus.agent(context, host)
  assert.deepEqual(agents.map(a => a.title), ["build", "✓ my agent"])
  agents[0].run?.()
  variants[2].run?.()
  variants[0].run?.()
  assert.deepEqual(calls, ["build", "ultra", undefined])
})

test("custom theme tokens, disabled rows and matched mouse releases", () => {
  const raised = { base: Symbol("surface"), high: Symbol("hover") }
  const text = { base: Symbol("text"), muted: Symbol("muted") }
  const event = {
    button: 0, modifiers: {}, consumed: 0,
    preventDefault() { this.consumed++ }, stopPropagation() { this.consumed++ },
  }
  class Box {
    children: Box[] = []
    destroyed = false
    backgroundColor?: symbol
    fg?: symbol
    declare onMouseDown: (e: typeof event) => void
    declare onMouseDrag: () => void
    declare onMouseUp: (e: typeof event) => void
    declare onMouseOver: () => void
    declare onMouseOut: () => void
    constructor(_renderer?: object, options?: object) { Object.assign(this, options) }
    add(child: Box) { this.children.push(child) }
    destroyRecursively() { this.destroyed = true }
  }
  const root = new Box()
  const context = { renderer: { root, width: 80, height: 24 }, theme: { background: { raised }, text } }
  const runtime = { core: { BoxRenderable: Box, ScrollBoxRenderable: Box, TextRenderable: Box },
    stringWidth: (s: string) => s.length }
  let runs = 0
  const destroy = renderMenu(context as unknown as Plugin.Context, runtime as unknown as MenuHost,
    [{ title: "Heading" }, { title: "Choice", run: () => runs++ }], 79, 23, () => {}, a => a.run?.())
  const overlay = root.children[0]
  const list = overlay.children[0]
  const [heading, row] = list.children
  assert.equal(list.backgroundColor, raised.base)
  assert.equal(heading.children[0].fg, text.muted)
  assert.equal(row.children[0].fg, text.base)
  heading.onMouseOver()
  assert.equal(heading.backgroundColor, undefined)
  row.onMouseOver()
  assert.equal(row.backgroundColor, raised.high)
  heading.onMouseDown(event)
  row.onMouseUp(event)
  assert.equal(event.consumed, 2)
  row.onMouseDown(event)
  row.onMouseDrag()
  row.onMouseUp(event)
  assert.equal(runs, 0)
  row.onMouseDown(event)
  row.onMouseUp(event)
  row.onMouseUp(event)
  assert.equal(runs, 1)
  row.onMouseOut()
  assert.equal(row.backgroundColor, undefined)
  destroy?.()
  assert.equal(overlay.destroyed, true)
})
