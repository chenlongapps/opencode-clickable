import type { Plugin } from "@opencode/plugin/tui"
import type { MouseEvent } from "@opentui/core"

type Renderer = Plugin.Context["renderer"]
type RawMouse = Pick<MouseEvent, "type" | "button" | "x" | "y"> &
  Partial<Pick<MouseEvent, "defaultPrevented" | "propagationStopped">>
type Input = Renderer
type Handler = (this: Input, event: RawMouse, ...rest: unknown[]) => boolean
const method = "processSingleMouseEvent"

type Feature = "details" | "glow"
type Press = (x: number, y: number, button: number) => void
type Subscription = { press: Press; reset: () => void }

export function supportsMouse(c: Plugin.Context) {
  return /^2\.[56]\.(0|[1-9]\d*)$/.test(c.app?.version ?? "") && c.renderer?.useMouse === true
}

// Shared across module reloads, but weakly keyed by the actual renderer.
const key = Symbol.for("opencode-clickable.parsed-mouse.v1")
type Registry = WeakMap<Input, NonNullable<ReturnType<typeof createManager>>>
const scope = globalThis as typeof globalThis & { [key]?: Registry }
const managers = scope[key] ??= new WeakMap()

function cleanup(fn: () => void) {
  try { fn() } catch { /* A feature or the renderer may already be disposed. */ }
}

function createManager(input: Input) {
  const original: unknown = Reflect.get(input, method)
  if (typeof original !== "function") return
  const next = original as Handler
  let descriptor: PropertyDescriptor | undefined
  let watching = false
  let destroyed = false
  const subscriptions = new Map<Feature, Subscription>()
  const slots = ["details", "glow"] as const

  // Blank cells and stopped child events may never reach the root. Observe
  // before native dispatch, which translates split-footer coordinates in place.
  const wrapped: Handler = function (event) {
    try {
      if (subscriptions.size && event.type === "down" && !event.defaultPrevented && !event.propagationStopped) {
        const { x, button } = event
        const offset: unknown = Reflect.get(input, "renderOffset")
        const y = event.y - (typeof offset === "number" ? offset : 0)
        if (Number.isInteger(x) && Number.isInteger(y) && x >= 0 && x < input.width && y >= 0 && y < input.height) {
          // Snapshot this press. A removed/replaced member is skipped and a
          // newly registered member only observes the next press.
          const details = subscriptions.get("details")
          const glow = subscriptions.get("glow")
          notify("details", details, sub => sub.press(x, y, button))
          notify("glow", glow, sub => sub.press(x, y, button))
        }
      }
    } catch { /* Unrecognized host input must not prevent native dispatch. */ }
    return Reflect.apply(next, this, arguments)
  }

  function notify(feature: Feature, sub: Subscription | undefined, call: (sub: Subscription) => void) {
    if (!sub || subscriptions.get(feature) !== sub) return
    try { call(sub) } catch { remove(feature, sub) }
  }

  function blur() {
    const details = subscriptions.get("details")
    const glow = subscriptions.get("glow")
    notify("details", details, sub => sub.reset())
    notify("glow", glow, sub => sub.reset())
  }

  function resize() {
    // Details repositions through its view lifecycle, including on resize.
    notify("glow", subscriptions.get("glow"), sub => sub.reset())
  }

  function uninstall() {
    if (watching) {
      watching = false
      cleanup(() => input.off("blur", blur))
      cleanup(() => input.off("resize", resize))
      cleanup(() => input.off("destroy", destroy))
    }
    cleanup(() => {
      if (Object.getOwnPropertyDescriptor(input, method)?.value !== wrapped) return
      if (descriptor) Object.defineProperty(input, method, descriptor)
      else if (!Reflect.deleteProperty(input, method)) return
      managers.delete(input)
    })
    // If a newer wrapper holds ours, it is now a passive forwarder. Retain
    // the weak registry entry so a reload doesn't build another outer layer.
  }

  function remove(feature: Feature, sub: Subscription) {
    if (subscriptions.get(feature) !== sub) return
    subscriptions.delete(feature)
    cleanup(sub.reset)
    if (!subscriptions.size) uninstall()
  }

  function destroy() {
    destroyed = true
    for (const feature of slots) {
      const sub = subscriptions.get(feature)
      if (sub) remove(feature, sub)
    }
    uninstall()
    managers.delete(input)
  }

  function start() {
    const current = Reflect.get(input, method)
    if (current === original) {
      descriptor = Object.getOwnPropertyDescriptor(input, method)
      let candidate = descriptor
      for (let proto = Reflect.getPrototypeOf(input); !candidate && proto; proto = Reflect.getPrototypeOf(proto)) {
        candidate = Object.getOwnPropertyDescriptor(proto, method)
      }
      if (!candidate || !("value" in candidate) || !candidate.writable) return false
      const replacement = descriptor ? { ...descriptor, value: wrapped } :
        { value: wrapped, writable: true, configurable: true, enumerable: true }
      if (!Reflect.defineProperty(input, method, replacement)) return false
    } else if (current !== wrapped && typeof current !== "function") {
      return false
    }
    // A later function may call the wrapper it captured. Never overwrite it:
    // if it replaces rather than chains, parsed observers simply stop seeing input.
    watching = true
    input.on("blur", blur)
    input.on("resize", resize)
    input.on("destroy", destroy)
    return true
  }

  return {
    subscribe(feature: Feature, press: Press, reset: Subscription["reset"]) {
      if (destroyed || input.isDestroyed) return
      const previous = subscriptions.get(feature)
      const sub = { press, reset }
      try {
        if (!subscriptions.size && !start()) return
        // Replace by identity: a stale unsubscriber cannot remove the new feature.
        subscriptions.set(feature, sub)
        if (previous) cleanup(previous.reset)
        return () => remove(feature, sub)
      } catch { if (!subscriptions.size) uninstall() }
    },
    clear(feature: Feature) {
      const sub = subscriptions.get(feature)
      if (sub) remove(feature, sub)
    },
  }
}

export function subscribePress(c: Plugin.Context, press: Press, reset: () => void, feature: Feature = "details") {
  try {
    if (!supportsMouse(c)) return
    const input: Input = c.renderer
    if (input.isDestroyed || typeof input.on !== "function" || typeof input.off !== "function") return
    let manager = managers.get(input)
    if (!manager) {
      manager = createManager(input)
      if (!manager) return
      managers.set(input, manager)
    }
    return manager.subscribe(feature, press, reset)
  } catch { /* Unsupported renderer. */ }
}

export function clearGlow(c: Plugin.Context) {
  if (c.renderer) managers.get(c.renderer)?.clear("glow")
}
