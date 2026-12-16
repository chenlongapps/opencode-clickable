import type { Plugin } from "@opencode/plugin/tui"
import type { OptimizedBuffer } from "@opentui/core"
import { clearGlow, subscribePress } from "./mouse-events.ts"

const duration = 500
const maxClicks = 32
const background = 2 // OpenTUI TargetChannel.BG, without a runtime import

function brightness(color: { r: number; g: number; b: number }) {
  return 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b
}

export function clickGlow(c: Plugin.Context, now = () => performance.now()) {
  const r = c.renderer
  const clicks: { x: number; y: number; start: number; ring: boolean }[] = []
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
    const theme = c.theme
    const tint = theme?.text?.base
    const base = theme?.background?.base
    const fallback = c.themeMode === "light" ? 0 : 1
    matrix[3] = tint?.r ?? fallback
    matrix[7] = tint?.g ?? fallback
    matrix[11] = tint?.b ?? fallback
    if (tint && base) {
      // At 25% strength a 0.4 brightness gap gives a 0.1 peak change.
      const bg = base.a === 0 ? 1 - fallback : brightness(base)
      const fg = brightness(tint)
      const gap = fallback ? fg - bg : bg - fg
      if (gap < 0.4 && fg !== fallback) {
        const mix = Math.min(1, (0.4 - gap) / Math.abs(fallback - fg))
        for (let i = 3; i <= 11; i += 4) matrix[i] += (fallback - matrix[i]) * mix
      }
    }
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
          if (click.ring && distance === 0) continue
          // Center the radial Gaussian inside the same outer cutoff as the spot.
          const weight = fade * (click.ring
            ? Math.exp(-16 * (Math.sqrt(distance) / radius - 0.6) ** 2)
            : Math.exp(-3 * distance / square))
          // Sparse x/y/weight triples. Blend each background once even on double-click.
          const key = y * width + x
          const index = indices.get(key)
          if (index !== undefined) {
            // Screen blend within the mask, keeping the shared 25% tint limit.
            mask[index] += (1 - mask[index]) * weight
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

  function press(x: number, y: number, button: 0 | 2) {
    if (clicks.length === maxClicks) clicks.shift()
    clicks.push({ x, y, start: now(), ring: button === 2 })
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
    if (!r || c.options?.clickGlow === false || process.env.OPENCODE_CLICKABLE_GLOW === "0" ||
        ![r.addPostProcessFn, r.removePostProcessFn, r.requestLive, r.dropLive, r.requestRender,
          r.nextRenderBuffer?.colorMatrix].every(fn => typeof fn === "function")) {
      clearGlow(c)
      return
    }
    dispose = subscribePress(c, (x, y, button) => {
      if (button === 0 || button === 2) press(x, y, button)
    }, cancel, "glow")
    return dispose
  } catch { /* Optional renderer capabilities are unavailable. */ }
}
