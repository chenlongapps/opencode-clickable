import assert from "node:assert/strict"
import { EventEmitter } from "node:events"
import test from "node:test"
import type { Plugin } from "@opencode/plugin/tui"
import { clickGlow } from "../src/ui/click-glow.ts"

function fixture() {
  let time = 0
  const native: object[] = []
  const calls = { live: 0, drops: 0, renders: 0, paints: 0 }
  const weights = new Map<number, number>()
  let verify = () => {}
  const tint = { r: 0.2, g: 0.4, b: 0.6 }
  const buffer = {
    width: 40, height: 12,
    colorMatrix(matrix: Float32Array, mask: Float32Array, strength: number, target: number) {
      calls.paints++
      // Run assertions outside the plugin's renderer error boundary.
      verify = () => check(matrix, mask, strength, target)
    },
  }
  function check(matrix: Float32Array, mask: Float32Array, strength: number, target: number) {
    assert.equal(target, 2)
    assert.equal(strength, 0.25)
    assert.deepEqual([matrix[3], matrix[7], matrix[11]], [tint.r, tint.g, tint.b].map(Math.fround))
    for (let i = 0; i < mask.length; i += 3) {
      const [x, y, value] = mask.subarray(i, i + 3)
      assert.ok(x >= 0 && x < 40 && y >= 0 && y < 12)
      assert.ok(value > 0 && value <= 1)
      assert.ok(!weights.has(y * 40 + x))
      weights.set(y * 40 + x, value)
    }
  }
  const hooks = new Set<(b: typeof buffer) => void>()
  const renderer = Object.assign(new EventEmitter(), {
    useMouse: true, width: 40, height: 12, nextRenderBuffer: buffer,
    terminalWidth: 40, terminalHeight: 12, resolution: { width: 400, height: 240 },
    processSingleMouseEvent(event: object) { native.push(event); return false },
    addPostProcessFn: hooks.add.bind(hooks),
    removePostProcessFn: hooks.delete.bind(hooks),
    requestLive() { calls.live++ },
    dropLive() { calls.drops++ },
    requestRender() { calls.renders++ },
  })
  const original = renderer.processSingleMouseEvent
  const context = { app: { version: "2.5.1" }, renderer, theme: { text: { base: tint } }, options: {} }
  function setup() { return clickGlow(context as unknown as Plugin.Context, () => time) }
  function down(x: number, y: number) {
    const event = Object.freeze({ type: "down", x, y, button: 0, modifiers: { ctrl: true } })
    assert.equal(renderer.processSingleMouseEvent(event), false)
    assert.equal(native.at(-1), event)
  }
  function frame(at: number) {
    time = at
    weights.clear()
    verify = () => {}
    for (const hook of hooks) hook(buffer)
    verify()
    return (x: number, y: number) => weights.get(y * 40 + x) ?? 0
  }
  return { renderer, context, setup, down, frame, native, calls, hooks, original, tint }
}

test("global presses produce a round Gaussian and leave the final frame untouched", () => {
  const h = fixture()
  const dispose = h.setup()
  for (const type of ["move", "up", "drag", "scroll", "down"]) {
    h.renderer.processSingleMouseEvent({ type, button: type === "down" ? 2 : 0, x: 5, y: 5 })
  }
  assert.equal(h.calls.renders, 0)
  h.down(5, 5)
  assert.equal(h.native.length, 6)
  const start = h.frame(0)
  assert.equal(start(5, 5), 1)
  assert.equal(start(7, 5), start(5, 6))
  assert.equal(start(6, 5), Math.fround(Math.exp(-0.75)))
  assert.equal(start(8, 5), 0)
  assert.equal(h.frame(5)(5, 5), 1)
  h.tint.r = 0
  assert.equal(h.frame(125)(5, 5), 0.84375)
  const middle = h.frame(250)
  assert.equal(middle(5, 5), 0.5)
  assert.ok(middle(9, 5) > 0)
  assert.equal(h.frame(500)(5, 5), 0)
  h.frame(750)
  assert.equal(h.hooks.size, 0)
  assert.deepEqual(h.calls, { live: 1, drops: 1, renders: 1, paints: 4 })
  dispose?.()
})

test("split-footer input uses surface coordinates and measured cell proportions", () => {
  const h = fixture()
  Object.assign(h.renderer, { renderOffset: 4, resolution: { width: 400, height: 120 } })
  const dispose = h.setup()
  h.down(2, 3)
  assert.equal(h.calls.live, 0)
  h.down(2, 5)
  const weight = h.frame(0)
  assert.equal(weight(2, 1), 1)
  assert.equal(weight(2, 2), weight(3, 1))
  dispose?.()
})

test("rapid overlapping and edge clicks share a live request and expire independently", () => {
  const h = fixture()
  const dispose = h.setup()
  h.down(0, 0)
  h.frame(100)
  for (let i = 0; i < 10; i++) h.down(39, 11)
  const both = h.frame(100)
  assert.ok(both(0, 0) > 0)
  assert.equal(both(39, 11), 1)
  assert.equal(h.frame(500)(0, 0), 0)
  assert.equal(h.calls.drops, 0)
  h.frame(600)
  assert.equal(h.calls.live, 1)
  assert.equal(h.calls.drops, 1)
  dispose?.()
})

test("blur, resize, reload and unload release hooks without replacing a later listener", () => {
  const h = fixture()
  const stale = h.setup()
  h.down(1, 1)
  const dispose = h.setup()
  stale?.()
  for (const name of ["resize", "blur"]) {
    h.down(2, 2)
    assert.equal(h.renderer.listenerCount(name), 1)
    h.renderer.emit(name)
    assert.equal(h.hooks.size, 0)
  }
  h.down(1, 1)
  const later = h.renderer.processSingleMouseEvent.bind(h.renderer)
  h.renderer.processSingleMouseEvent = later
  dispose?.()
  assert.equal(h.renderer.processSingleMouseEvent, later)
  h.down(1, 1)
  assert.deepEqual(h.renderer.eventNames(), [])
  assert.equal(h.native.length, 5)
  assert.deepEqual(h.calls, { live: 4, drops: 4, renders: 8, paints: 0 })
})

test("disabled or incomplete hosts leave input intact and failed paint releases live mode", () => {
  const h = fixture()
  const dispose = h.setup()
  h.renderer.nextRenderBuffer.colorMatrix = () => { throw Error("unsupported") }
  h.down(3, 4)
  h.frame(10)
  assert.equal(h.calls.drops, 1)
  assert.equal(h.hooks.size, 0)
  assert.equal(h.renderer.processSingleMouseEvent, h.original)
  dispose?.()
  h.context.options = { clickGlow: false }
  assert.equal(h.setup(), undefined)
  h.context.options = {}
  Object.assign(h.renderer, { requestLive: undefined })
  assert.equal(h.setup(), undefined)
  assert.equal(h.renderer.processSingleMouseEvent, h.original)
})
