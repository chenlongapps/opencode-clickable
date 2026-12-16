import assert from "node:assert/strict"
import { EventEmitter } from "node:events"
import test from "node:test"
import type { Plugin } from "@opencode/plugin/tui"
import { subscribePress } from "../src/ui/mouse-events.ts"

type Event = { type: string; x: number; y: number; button: number; modifiers?: object;
  defaultPrevented?: boolean; propagationStopped?: boolean }
const down: Event = Object.freeze({ type: "down", x: 2, y: 5, button: 0, modifiers: { ctrl: true } })
const noop = () => {}

class Renderer extends EventEmitter {
  useMouse = true
  isDestroyed = false
  width = 12
  height = 8
  renderOffset = 3
  native: unknown[][] = []
  processSingleMouseEvent(e: Event, extra?: object) {
    this.native.push([this, e, extra])
    return e.type === "down"
  }
}

function host(renderer = new Renderer()) {
  return { renderer, context: { app: { version: "2.5.1" }, renderer } as unknown as Plugin.Context }
}

test("both features share one wrapper and receive a surface press before the unchanged native call", () => {
  const { renderer: r, context: c } = host()
  const order: unknown[][] = []
  const extra = { passthrough: true }
  const native = r.processSingleMouseEvent
  for (const first of ["glow", "details"] as const) {
    const other = first === "glow" ? "details" : "glow"
    const stopFirst = subscribePress(c, (...p) => order.push([first, r.native.length, ...p]), noop, first)
    const installed = r.processSingleMouseEvent
    const stopOther = subscribePress(c, (...p) => order.push([other, r.native.length, ...p]), noop, other)
    assert.ok(stopFirst && stopOther)
    assert.equal(r.processSingleMouseEvent, installed)
    assert.notEqual(installed, native)
    for (const e of [down, {...down, type: "drag"}, {...down, x: -1}, {...down, y: 2},
      {...down, y: 3.5}, {...down, defaultPrevented: true}, {...down, propagationStopped: true}]) {
      assert.equal(r.processSingleMouseEvent(e, extra), e.type === "down")
      const [receiver, original, rest] = r.native.at(-1)!
      assert.equal(receiver, r)
      assert.equal(original, e)
      assert.equal(rest, extra)
    }
    assert.deepEqual(order.splice(0), [["details", r.native.length - 7, 2, 2, 0], ["glow", r.native.length - 7, 2, 2, 0]])
    assert.equal(r.listenerCount("blur"), 1)
    assert.equal(r.listenerCount("resize"), 1)
    assert.equal(r.listenerCount("destroy"), 1)
    stopFirst()
    assert.equal(r.processSingleMouseEvent, installed)
    stopOther()
    assert.equal(r.processSingleMouseEvent, native)
    assert.equal(Object.hasOwn(r, "processSingleMouseEvent"), false)
    assert.deepEqual(r.eventNames(), [])
  }
  assert.equal(r.native.length, 14)
})

test("a failed observer and a failing teardown cannot interfere with the other observer or native errors", () => {
  const { renderer: r, context: c } = host()
  let seen = 0
  const expected = Error("native")
  Object.defineProperty(r, "processSingleMouseEvent", {
    value: function (this: Renderer, e: Event, extra?: object) {
      Renderer.prototype.processSingleMouseEvent.call(this, e, extra)
      throw expected
    }, writable: true, configurable: true, enumerable: false,
  })
  const own = Object.getOwnPropertyDescriptor(r, "processSingleMouseEvent")
  const details = subscribePress(c, () => { throw Error("press") }, () => { throw Error("reset") })
  const glow = subscribePress(c, () => seen++, noop, "glow")
  assert.ok(details && glow)
  for (let i = 0; i < 2; i++) assert.throws(() => r.processSingleMouseEvent(down), e => e === expected)
  assert.equal(seen, 2)
  assert.equal(r.native.length, 2)
  details()
  glow()
  assert.deepEqual(Object.getOwnPropertyDescriptor(r, "processSingleMouseEvent"), own)
})

test("a later wrapper stays outermost during unload and module reload", async () => {
  const { renderer: r, context: c } = host()
  const calls: string[] = []
  const before = r.processSingleMouseEvent
  r.processSingleMouseEvent = function (event, extra) {
    calls.push("earlier")
    return before.call(this, event, extra)
  }
  const earlier = r.processSingleMouseEvent
  const old = subscribePress(c, () => calls.push("old"), noop, "details")!
  const parsed = r.processSingleMouseEvent
  const later: typeof parsed = function (this: Renderer, event, extra) {
    calls.push("later")
    return parsed.call(this, event, extra)
  }
  r.processSingleMouseEvent = later
  old()
  r.processSingleMouseEvent(down)
  assert.deepEqual(calls.splice(0), ["later", "earlier"])
  const url = new URL("../src/ui/mouse-events.ts?reload", import.meta.url).href
  const fresh = (await import(url)).subscribePress as typeof subscribePress
  const stop = fresh(c, () => calls.push("new"), noop)!
  old()
  assert.equal(r.processSingleMouseEvent, later)
  r.processSingleMouseEvent(down)
  assert.deepEqual(calls.splice(0), ["later", "new", "earlier"])
  stop()
  assert.equal(r.processSingleMouseEvent, later)
  assert.deepEqual(r.eventNames(), [])
  r.processSingleMouseEvent = parsed // The third party uninstalls and restores its predecessor.
  const restored = fresh(c, () => calls.push("restored"), noop)!
  restored()
  assert.equal(r.processSingleMouseEvent, earlier)
  assert.equal(r.native.length, 2)
})

test("a non-chaining replacement is never overwritten", () => {
  const { renderer: r, context: c } = host()
  const stop = subscribePress(c, () => assert.fail("should not run"), noop)!
  const foreign = () => false
  r.processSingleMouseEvent = foreign
  const next = subscribePress(c, () => assert.fail("should not run"), noop)!
  stop()
  assert.equal(r.processSingleMouseEvent, foreign)
  assert.equal(r.processSingleMouseEvent(down), false)
  next()
  assert.equal(r.processSingleMouseEvent, foreign)
})

test("additions wait for the next event, stale cleanup and removed callbacks are ignored", () => {
  const { renderer: r, context: c } = host()
  const calls: string[] = []
  const old = subscribePress(c, () => calls.push("old"), () => calls.push("reset"), "glow")!
  let newer: (() => void) | undefined
  const details = subscribePress(c, () => {
    calls.push("details")
    newer ??= subscribePress(c, () => calls.push("new"), noop, "glow")
    old()
  }, noop)!
  r.processSingleMouseEvent(down)
  assert.deepEqual(calls, ["details", "reset"])
  r.processSingleMouseEvent(down)
  assert.deepEqual(calls, ["details", "reset", "details", "new"])
  details()
  newer?.()
  assert.equal(r.native.length, 2)
})

test("blur, resize and destroy preserve distinct features and renderer isolation", () => {
  const a = host(), b = host()
  const calls: string[] = []
  const details = subscribePress(a.context, () => calls.push("details"), () => calls.push("close"))!
  const glow = subscribePress(a.context, () => calls.push("glow"), () => calls.push("reset"), "glow")!
  const other = subscribePress(b.context, () => calls.push("other"), noop)!
  a.renderer.emit("resize")
  a.renderer.emit("blur")
  b.renderer.processSingleMouseEvent(down)
  assert.deepEqual(calls.splice(0), ["reset", "close", "reset", "other"])
  const wrapper = a.renderer.processSingleMouseEvent
  a.renderer.isDestroyed = true
  a.renderer.emit("destroy")
  details()
  glow()
  assert.deepEqual(a.renderer.eventNames(), [])
  assert.equal(a.renderer.processSingleMouseEvent, Renderer.prototype.processSingleMouseEvent)
  assert.equal(subscribePress(a.context, noop, noop), undefined)
  wrapper.call(a.renderer, down)
  b.renderer.processSingleMouseEvent(down)
  assert.deepEqual(calls, ["close", "reset", "other"])
  other()
})

test("partial initialization rolls back and sealed methods degrade without changing the host", () => {
  const { renderer: r, context: c } = host()
  r.on = function (name, listener) {
    if (name === "destroy") throw Error("unavailable")
    EventEmitter.prototype.on.call(this, name, listener)
    return this
  }
  assert.equal(subscribePress(c, noop, noop), undefined)
  assert.equal(Object.hasOwn(r, "processSingleMouseEvent"), false)
  assert.deepEqual(r.eventNames(), [])

  const other = host()
  Object.defineProperty(other.renderer, "processSingleMouseEvent", { value: Renderer.prototype.processSingleMouseEvent })
  assert.equal(subscribePress(other.context, noop, noop), undefined)
  assert.equal(other.renderer.processSingleMouseEvent(down), true)
  assert.deepEqual(other.renderer.eventNames(), [])
})
