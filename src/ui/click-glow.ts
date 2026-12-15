import type { Plugin } from "@opencode/plugin/tui"
import type { OptimizedBuffer } from "@opentui/core"
import { subscribeGlow } from "./host.ts"

const duration = 500
const maxClicks = 32
const background = 2 // OpenTUI TargetChannel.BG, without a runtime import

export function clickGlow(c: Plugin.Context, now = () => performance.now()) {
  const r = c.renderer
  const clicks: { x: number; y: number; start: number }[] = []
  const indices = new Map<number, number>()
  const matrix = new Float32Array(16)
  matrix[15] = 1
  let mask = new Float32Array(0)
  let used = 0
  let updated = -Infinity
  let live = false
  let registered = false
  let dispose: (() => void) | undefined

  function stop() {
    clicks.length = 0
    indices.clear()
    if (registered) {
      registered = false
      try { r.removePostProcessFn(paint) } catch { /* Renderer gone. */ }
    }
    if (live) {
      live = false
      try { r.dropLive() } catch { /* Renderer gone. */ }
    }
  }

  function cancel() {
    if (!registered && !live) return
    stop()
    try { r.requestRender() } catch { /* Renderer gone. */ }
  }

  function update(time: number, width: number, height: number) {
    const pixels = r.resolution
    const ratio = pixels && pixels.width > 0 && pixels.height > 0
      ? pixels.height * r.terminalWidth / (pixels.width * r.terminalHeight) : 2
    const aspect = Number.isFinite(ratio) && ratio > 0 ? ratio : 2
    const tint = c.theme?.text?.base
    const fallback = c.themeMode === "light" ? 0 : 1
    matrix[3] = tint?.r ?? fallback
    matrix[7] = tint?.g ?? fallback
    matrix[11] = tint?.b ?? fallback
    indices.clear()
    used = 0
    for (const click of clicks) {
      const t = (time - click.start) / duration
      // Expand promptly, but ease brightness down slowly while the spot grows.
      const radius = 5 - 3 * (1 - t) ** 3
      const fade = 1 - t * t * (3 - 2 * t)
      const square = radius * radius
      const rows = Math.floor(radius / aspect)
      const cols = Math.floor(radius)
      for (let y = Math.max(0, click.y - rows); y <= Math.min(height - 1, click.y + rows); y++) {
        const dy = (y - click.y) * aspect
        for (let x = Math.max(0, click.x - cols); x <= Math.min(width - 1, click.x + cols); x++) {
          const distance = (x - click.x) ** 2 + dy * dy
          if (distance > square) continue
          const weight = fade * Math.exp(-3 * distance / square)
          // Sparse x/y/weight triples. Blend each background once even on double-click.
          const key = y * width + x
          const index = indices.get(key)
          if (index !== undefined) {
            mask[index] = Math.max(mask[index], weight)
            continue
          }
          if (used === mask.length) {
            const larger = new Float32Array(Math.max(192, used * 2))
            larger.set(mask)
            mask = larger
          }
          mask[used++] = x
          mask[used++] = y
          indices.set(key, used)
          mask[used++] = weight
        }
      }
    }
    updated = time
  }

  function paint(buffer: OptimizedBuffer) {
    if (!registered) return
    try {
      const time = now()
      while (clicks.length && time - clicks[0].start >= duration) {
        clicks.shift()
        updated = -Infinity
      }
      // The host already repainted the scene. Leave this final frame untouched.
      if (!clicks.length) return stop()
      if (time - updated >= 1000 / 60) update(time, buffer.width, buffer.height)
      buffer.colorMatrix(matrix, mask.subarray(0, used), 0.25, background)
    } catch { dispose?.() }
  }

  function press(x: number, y: number) {
    if (clicks.length === maxClicks) clicks.shift()
    clicks.push({ x, y, start: now() })
    updated = -Infinity
    if (!registered) {
      r.addPostProcessFn(paint)
      registered = true
      r.requestLive()
      live = true
    }
    r.requestRender()
  }

  try {
    dispose = subscribeGlow(c, press, cancel) || undefined
    return dispose
  } catch { /* Optional renderer capabilities are unavailable. */ }
}
