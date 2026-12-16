import type { Plugin } from "@opencode/plugin/tui"
import { BoxRenderable, OptimizedBuffer, RGBA, ScrollBoxRenderable, StyledText, TextRenderable, type TextChunk } from "@opentui/core"
import { createComputed, createMemo, createRoot, createSignal, onCleanup } from "solid-js"
import { placement, segments } from "./popover.ts"
import { contextWindow, sources } from "../core/context.ts"

const number = (value: number) => value.toLocaleString("en-US")
const percent = (value: number) => value.toFixed(1) + "%"

type Theme = Plugin.Context["theme"]

function mix(a: RGBA, b: RGBA, t: number) {
  return RGBA.fromValues(a.r + (b.r - a.r) * t, a.g + (b.g - a.g) * t, a.b + (b.b - a.b) * t)
}

function gray(color: RGBA) {
  const level = color.r * .299 + color.g * .587 + color.b * .114
  return RGBA.fromValues(level, level, level)
}

function breakdownColors(theme: Theme, background: RGBA, count: number) {
  // Reserve a midtone for Other, even on themes with a single categorical scale.
  const other = gray(mix(background, theme.text.base, .48))
  if (theme.categorical.length <= 1) {
    return [.92, .34, .76, .22, .62].map(t => mix(background, theme.text.base, t)).concat(other)
  }
  const colors: RGBA[] = []
  for (let i = 0; i < count - 1; i++) {
    const hue = theme.categorical[i % theme.categorical.length]
    // Nearby shades can collapse to the same terminal color. Prefer the
    // categorical fill, then try stronger shades of that same theme hue.
    let best = hue[500], distance = -1
    for (const shade of [hue[500], hue[400], hue[300], hue[200], hue[100], hue[600]]) {
      const nearest = Math.min(...[background, other, ...colors].map(color =>
        Math.hypot(shade.r - color.r, shade.g - color.g, shade.b - color.b)))
      if (nearest > distance) {
        best = shade
        distance = nearest
      }
      if (distance >= 0.25) break
    }
    colors.push(mix(best, gray(best), .2))
  }
  return [...colors, other]
}

function details(c: Plugin.Context, sessionID: string) {
  const [rows, setRows] = createSignal<Awaited<ReturnType<typeof sources>>>()
  const current = createMemo(() => {
    try {
      const route = c.ui.router.current()
      if (route.type === "session" && route.sessionID === sessionID) return contextWindow(c, sessionID)
    } catch { /* Session data may disappear during navigation. */ }
  }, undefined, { equals: (a, b) => a?.id === b?.id && a?.used === b?.used && a?.limit === b?.limit &&
    a?.name === b?.name && a?.start === b?.start && a?.end === b?.end &&
    a?.model.id === b?.model.id && a?.model.providerID === b?.model.providerID })

  createComputed(() => {
    const request = current()
    setRows(undefined)
    if (!request) return
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 2000)
    onCleanup(() => { clearTimeout(timer); controller.abort() })
    void sources(c, sessionID, request, controller.signal).then(value => {
      clearTimeout(timer)
      if (!controller.signal.aborted) setRows(value)
    })
  })
  return { current, rows }
}

type Rect = NonNullable<ReturnType<typeof placement>>

// A fading native node would still participate in hit testing. Only composite
// its last painted cells during exit, after removing the scroll box.
function fade(r: Plugin.Context["renderer"], rect: Rect, opacity: number) {
  const { width, height, top, left, dx, dy } = rect
  const copy = OptimizedBuffer.create(width, height, r.widthMethod, { owner: r.nativeScene })
  const start = performance.now()
  let timer: ReturnType<typeof setTimeout>
  let stopped = false
  function stop() {
    if (stopped) return
    stopped = true
    clearTimeout(timer)
    r.removePostProcessFn(paint)
    copy.destroy()
    r.requestRender()
  }
  function paint(buffer: OptimizedBuffer) {
    const t = (performance.now() - start) / 100
    if (stopped || t >= 1) return
    const shift = Math.round(t)
    buffer.pushOpacity(opacity * (1 - t) ** 2)
    try { buffer.drawFrameBuffer(left + dx * shift, top + dy * shift, copy) }
    finally { buffer.popOpacity() }
  }
  function step() {
    if (performance.now() - start >= 100) return stop()
    r.requestRender()
    timer = setTimeout(step, 16)
  }
  try {
    copy.drawFrameBuffer(0, 0, r.currentRenderBuffer, left, top, width, height)
    r.addPostProcessFn(paint)
    step()
    return stop
  } catch { stop() }
}

export function mount(c: Plugin.Context, sessionID: string, locate: () => Parameters<typeof placement>[2] | undefined,
  close: (animate?: boolean) => void) {
  const r = c.renderer
  const view = new ScrollBoxRenderable(r, {
    position: "absolute", zIndex: 2400, scrollX: false, scrollbarOptions: { visible: false },
    contentOptions: { minHeight: 0 }, onMouseScroll(e) { e.stopPropagation() },
    onMouseDown(e) { e.preventDefault(); e.stopPropagation() },
  })
  view.focusable = false
  let rect: Rect | undefined
  let dispose: (() => void) | undefined
  let timer: ReturnType<typeof setTimeout>
  const start = performance.now()
  function destroy(animate: boolean) {
    clearTimeout(timer)
    clearTimeout(retry)
    r.removePostProcessFn(afterPaint)
    dispose?.()
    let cancel
    try { if (animate && rect && view.width && view.height) cancel = fade(r, { ...rect, left: view.screenX, top: view.screenY }, view.opacity) } catch { /* Busy output. */ }
    view.destroyRecursively()
    return cancel
  }
  function move() {
    if (!rect) return
    const t = Math.min(1, (performance.now() - start) / 150)
    view.opacity = 1 - .8 * (1 - t) ** 2
    view.left = rect.left + (t < .35 ? rect.dx : 0)
    view.top = rect.top + (t < .35 ? rect.dy : 0)
    clearTimeout(timer)
    if (t < 1) timer = setTimeout(move, 16)
  }
  const [width, setWidth] = createSignal(0)
  let rows = 1
  let preferredWidth = 28
  let retry: ReturnType<typeof setTimeout> | undefined
  function afterPaint() {
    queueMicrotask(() => { if (!view.isDestroyed) check() })
  }
  function check(final = false) {
    try {
      const anchor = locate()
      const next = anchor && placement(r.width, r.height, anchor, rows, preferredWidth)
      // A resize can publish layout before the new native hit grid is ready.
      if (!next) {
        if (final) return close()
        retry ??= setTimeout(() => check(true), 50)
        return
      }
      clearTimeout(retry)
      retry = undefined
      if (rect && next.width === rect.width && next.height === rect.height && next.left === rect.left &&
          next.top === rect.top && next.dx === rect.dx && next.dy === rect.dy) return
      rect = next
      view.width = next.width
      view.height = next.height
      move()
      setWidth(next.width)
    } catch { queueMicrotask(() => { if (!view.isDestroyed) close() }) }
  }
  try {
    check()
    createRoot(stop => {
      dispose = stop
      const data = details(c, sessionID)
      createComputed(() => {
        const layout = renderDetails(c, view, data, width())
        rows = layout.rows
        preferredWidth = layout.preferredWidth
        check()
      })
    })
    r.root.add(view)
    r.addPostProcessFn(afterPaint)
    return { view, destroy }
  } catch (error) { destroy(false); throw error }
}


function renderDetails(c: Plugin.Context, view: ScrollBoxRenderable, data: ReturnType<typeof details>, width: number) {
  const r = c.renderer
  const theme = c.theme.surface("dialog")
  const value = data.current()
  const capacity = value ? number(value.used) + " / " + number(value.limit) : "Usage unavailable"
  const usage = value ? percent(value.percent) : ""
  const items = data.rows()?.map(item => ({ ...item, count: number(item.tokens), share: percent(item.percent) }))
  const shareLength = items ? Math.max(...items.map(item => item.share.length)) : 0
  // Include the marker and space, then measure the three aligned ASCII columns.
  const columns = items ? 2 + Math.max(...items.map(item => item.label.length)) +
    Math.max(...items.map(item => item.count.length)) + shareLength : 0
  const preferredWidth = Math.max(capacity.length + usage.length + 6, columns + 5) + 4
  const pad = width >= preferredWidth - 2 ? 2 : 1
  const size = Math.max(1, width - pad * 2)
  const { base, muted } = theme.text
  // Keep categories on one line even if the terminal cannot fit all three columns.
  const entryWidth = Math.max(size, columns + 2)
  view.scrollX = entryWidth > size
  view.backgroundColor = c.theme.background.raised.base
  view.paddingLeft = view.paddingRight = pad
  for (const child of view.getChildren()) child.destroyRecursively()
  let rows = 0
  function chunk(text: string, fg = base): TextChunk {
    return { __isChunk: true, text, fg, attributes: 0 }
  }
  function line(...parts: TextChunk[]) {
    view.add(new TextRenderable(r, { content: new StyledText(parts), selectable: false,
      width: entryWidth, height: 1, flexShrink: 0, truncate: true, wrapMode: "none" }))
    rows++
  }
  function pair(left: TextChunk, right: TextChunk) {
    if (left.text.length + right.text.length >= size) {
      line(left)
      line({ ...right, text: right.text.padStart(size) })
    } else line(left, { ...right, text: right.text.padStart(size - left.text.length) })
  }
  function bar(widths: number[], colors: RGBA[]) {
    const box = new BoxRenderable(r, { width: size, height: 1, flexDirection: "row", flexShrink: 0 })
    widths.forEach((width, i) => {
      if (width > 0) box.add(new BoxRenderable(r, { width, height: 1, flexShrink: 0, backgroundColor: colors[i] }))
    })
    view.add(box)
    rows++
  }

  const background = c.theme.background.raised.base
  const track = mix(background, base, .18)
  line(chunk(" "))
  if (value) {
    const accent = theme.hue.accent[500]
    pair(chunk(capacity), chunk(usage, mix(accent, base, .45)))
    const used = Math.round(size * Math.min(1, value.used / value.limit))
    bar([used, size - used], [accent, track])
  } else line(chunk(capacity, muted))
  if (items) {
    line(chunk(" "))
    pair(chunk("Breakdown", mix(muted, base, .25)), chunk("Estimated", muted))
    const colors = breakdownColors(theme, background, items.length)
    bar(segments(items.map(item => item.tokens), size), colors)

    const shareWidth = shareLength + (entryWidth >= columns + 3 ? 2 : 1)
    items.forEach(({ label, count, share }, i) => {
      const nameWidth = entryWidth - 2 - count.length - shareWidth
      line(chunk("■ ", colors[i]), chunk(label.padEnd(nameWidth)), chunk(count), chunk(share.padStart(shareWidth), muted))
    })
  }
  line(chunk(" "))
  return { rows, preferredWidth }
}
