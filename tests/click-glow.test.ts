import assert from "node:assert/strict"
import { EventEmitter } from "node:events"
import test from "node:test"
import type { Plugin } from "@opencode/plugin/tui"
import { subscribePress } from "../src/ui/mouse-events.ts"
import { clickGlow } from "../src/ui/click-glow.ts"

function fixture() {
  let time = 0
  const native: object[] = []
  const calls = { live: 0, drops: 0, renders: 0, paints: 0 }
  const weights = new Map<number, number>()
  let verify = () => {}
  const tint = { r: 0.2, g: 0.4, b: 0.6 }
  let color: number[] = []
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
    color = [matrix[3], matrix[7], matrix[11]]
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
  function down(x: number, y: number, button = 0) {
    const event = Object.freeze({ type: "down", x, y, button, modifiers: { ctrl: true } })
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
  return { renderer, context, setup, down, frame, native, calls, hooks, original, tint, get color() { return color } }
}

test("global presses produce a round Gaussian and leave the final frame untouched", () => {
  const h = fixture()
  const dispose = h.setup()
  for (const type of ["move", "up", "drag", "scroll", "down"]) {
    h.renderer.processSingleMouseEvent({ type, button: type === "down" ? 1 : 2, x: 5, y: 5 })
  }
  assert.equal(h.calls.renders, 0)
  h.down(5, 5)
  assert.equal(h.native.length, 6)
  const start = h.frame(0)
  assert.deepEqual(h.color, [0.2, 0.4, 0.6].map(Math.fround))
  assert.equal(start(5, 5), 1)
  assert.equal(start(7, 5), start(5, 6))
  assert.equal(start(6, 5), Math.fround(Math.exp(-0.75)))
  assert.equal(start(8, 5), 0)
  assert.equal(h.frame(5)(5, 5), 1)
  h.tint.r = 0
  assert.equal(h.frame(125)(5, 5), 0.84375)
  assert.equal(h.color[0], 0)
  const middle = h.frame(250)
  assert.equal(middle(5, 5), 0.5)
  assert.ok(middle(9, 5) > 0)
  assert.equal(h.frame(500)(5, 5), 0)
  h.frame(750)
  assert.equal(h.hooks.size, 0)
  assert.deepEqual(h.calls, { live: 1, drops: 1, renders: 1, paints: 4 })
  dispose?.()
})

test("right presses expand a hollow radial Gaussian and release live mode at 500 ms", () => {
  const h = fixture()
  const dispose = h.setup()
  h.down(5, 5, 2)
  const start = h.frame(0)
  assert.equal(start(5, 5), 0)
  assert.equal(start(6, 5), Math.fround(Math.exp(-0.16)))
  assert.equal(start(7, 5), start(5, 6))
  assert.equal(start(8, 5), 0)
  const mid = h.frame(250)
  assert.equal(mid(5, 5), 0)
  assert.ok(mid(8, 5) > mid(7, 5) && mid(8, 5) > mid(9, 5))
  assert.ok(mid(8, 5) <= 0.5)
  assert.ok(h.frame(480)(8, 5) < 0.01)
  h.frame(500)
  h.frame(1000)
  assert.equal(h.hooks.size, 0)
  assert.deepEqual(h.calls, { live: 1, drops: 1, renders: 1, paints: 3 })
  dispose?.()
})

test("a second press at the same spot blends immediately and retains both timelines", () => {
  const h = fixture()
  const dispose = h.setup()
  h.down(5, 5)
  const first = h.frame(125)
  const edge = first(8, 5)
  const inner = first(6, 5)
  assert.ok(edge > 0)
  h.down(5, 5)
  const both = h.frame(125)
  assert.equal(both(8, 5), edge)
  assert.equal(both(6, 5), Math.fround(1 - (1 - inner) * (1 - Math.exp(-0.75))))
  assert.equal(h.frame(250)(5, 5), 1 - (1 - 0.5) * (1 - 0.84375))
  assert.equal(h.frame(500)(5, 5), 0.15625)
  assert.equal(h.calls.drops, 0)
  assert.equal(h.frame(625)(5, 5), 0)
  assert.deepEqual(h.calls, { live: 1, drops: 1, renders: 2, paints: 4 })
  dispose?.()
})

test("a burst retains the latest 32 presses and restarts cleanly after idle", () => {
  const h = fixture()
  const dispose = h.setup()
  h.down(0, 0)
  h.down(10, 0)
  for (let i = 0; i < 31; i++) h.down(20, 0)
  const burst = h.frame(0)
  assert.equal(burst(0, 0), 0)
  assert.equal(burst(10, 0), 1)
  assert.equal(burst(20, 0), 1)
  assert.equal(h.hooks.size, 1)
  h.frame(500)
  assert.equal(h.hooks.size, 0)
  h.down(30, 0)
  const next = h.frame(501)
  assert.equal(next(20, 0), 0)
  assert.ok(next(30, 0) > 0)
  h.frame(1000)
  assert.equal(h.calls.live, 2)
  assert.equal(h.calls.drops, 2)
  dispose?.()
})

test("alternating clicks blend softly without erasing another glow's center", () => {
  const h = fixture()
  const dispose = h.setup()
  h.down(0, 0, 2)
  h.down(0, 0)
  h.frame(100)
  h.down(0, 0, 2)
  h.down(0, 0, 2)
  const mixed = h.frame(100)
  assert.equal(mixed(0, 0), Math.fround(0.896))
  assert.ok(mixed(1, 0) > Math.exp(-0.16) && mixed(1, 0) < 1)
  const ring = h.frame(500)
  assert.equal(ring(0, 0), 0)
  assert.ok(ring(3, 0) > 0)
  h.frame(600)
  assert.equal(h.calls.live, 1)
  assert.equal(h.calls.drops, 1)
  dispose?.()
})

test("both shapes track live theme changes and preserve contrast on black, white and muted surfaces", () => {
  for (const button of [0, 2]) {
    const h = fixture()
    const dispose = h.setup()
    h.down(5, 5, button)
    function theme(at: number, mode: string, bg: number, rgb: number[]) {
      const [r, g, b] = rgb
      Object.assign(h.context, { themeMode: mode, theme: {
        text: { base: { r, g, b } }, background: { base: { r: bg, g: bg, b: bg, a: 1 } },
      } })
      h.frame(at)
      return h.color
    }
    assert.deepEqual(theme(0, "dark", 0, [1, 1, 1]), [1, 1, 1])
    assert.deepEqual(theme(50, "light", 1, [0, 0, 0]), [0, 0, 0])
    assert.deepEqual(theme(100, "dark", 0, [0.3, 0.8, 0.7]), [0.3, 0.8, 0.7].map(Math.fround))
    assert.ok(theme(150, "dark", 0.2, [0.21, 0.21, 0.21]).every(v => Math.abs(v - 0.6) < 1e-6))
    assert.ok(theme(200, "light", 0.8, [0.79, 0.79, 0.79]).every(v => Math.abs(v - 0.4) < 1e-6))
    dispose?.()
  }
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

test("popover dismissal forwards the same native press exactly once with or without glow", () => {
  for (const enabled of [true, false]) {
    const h = fixture()
    Object.assign(h.context.options, { clickGlow: enabled })
    const glow = h.setup()
    const seen: number[] = []
    const stop = subscribePress(h.context as unknown as Plugin.Context, (x, y) => {
      seen.push(x, y, h.native.length)
      stop?.()
    }, () => {})
    h.down(6, 4)
    assert.deepEqual(seen, [6, 4, 0])
    assert.equal(h.native.length, 1)
    assert.equal(h.calls.live, Number(enabled))
    glow?.()
    assert.equal(h.renderer.processSingleMouseEvent, h.original)
  }
})
